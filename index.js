require('dotenv').config();

const fastify = require('fastify')({ logger: true });
const cors = require('@fastify/cors');
const { Pool } = require('pg');
const dayjs = require('dayjs');

fastify.register(cors, {
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
});

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('railway') || process.env.DATABASE_URL?.includes('render') || process.env.DATABASE_URL?.includes('neon') || process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: false }
    : false,
});

async function query(sql, params = []) {
  const result = await pool.query(sql, params);
  return result;
}

async function getOne(sql, params = []) {
  const result = await query(sql, params);
  return result.rows[0] || null;
}

async function getAll(sql, params = []) {
  const result = await query(sql, params);
  return result.rows;
}

async function initDB() {
  await query(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id SERIAL PRIMARY KEY,
      nombre VARCHAR(150) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      password VARCHAR(150) NOT NULL,
      rol VARCHAR(20) NOT NULL CHECK (rol IN ('admin', 'medico', 'secretaria', 'paciente'))
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS citas (
      id SERIAL PRIMARY KEY,
      paciente_nombre VARCHAR(150) NOT NULL,
      telefono VARCHAR(30),
      fecha_hora TIMESTAMP NOT NULL,
      direccion_manual TEXT,
      direccion_mapa TEXT,
      lat NUMERIC(10, 7),
      lng NUMERIC(10, 7),
      estado VARCHAR(30) DEFAULT 'programada',
      medico_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      medico_realizo_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      notificado BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS config (
      clave VARCHAR(100) PRIMARY KEY,
      valor INTEGER
    )
  `);

  await query(`
    INSERT INTO config (clave, valor)
    VALUES ('dias_aviso', 1)
    ON CONFLICT (clave) DO NOTHING
  `);

  await query(`
    INSERT INTO usuarios (id, nombre, email, password, rol)
    VALUES
      (1, 'Administrador', 'admin@test.com', 'admin123', 'admin'),
      (2, 'Dr. House', 'medico@test.com', '12345', 'medico'),
      (3, 'Dra. María', 'maria@test.com', '12345', 'medico'),
      (4, 'Secretaria Ana', 'secretaria@test.com', '12345', 'secretaria')
    ON CONFLICT (id) DO NOTHING
  `);

  await query(`SELECT setval('usuarios_id_seq', COALESCE((SELECT MAX(id) FROM usuarios), 1), true)`);
  await query(`SELECT setval('citas_id_seq', COALESCE((SELECT MAX(id) FROM citas), 1), true)`);
}

fastify.get('/', async () => {
  return {
    ok: true,
    message: 'Backend médico funcionando con Fastify y PostgreSQL',
  };
});

fastify.get('/health', async () => {
  const result = await getOne('SELECT NOW() AS fecha_servidor');
  return {
    ok: true,
    database: 'PostgreSQL',
    fecha_servidor: result.fecha_servidor,
  };
});

fastify.post('/login', async (request, reply) => {
  try {
    const { email, password } = request.body || {};

    if (!email || !password) {
      return reply.code(400).send({ error: 'Correo y contraseña son obligatorios' });
    }

    const user = await getOne(
      `SELECT id, nombre, email, password, rol FROM usuarios WHERE email = $1`,
      [String(email).trim()]
    );

    if (!user || user.password !== String(password)) {
      return reply.code(401).send({ error: 'Credenciales incorrectas' });
    }

    return reply.send({
      id: user.id,
      nombre: user.nombre,
      email: user.email,
      rol: user.rol,
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.get('/medicos', async (_request, reply) => {
  try {
    const medicos = await getAll(
      `SELECT id, nombre, email FROM usuarios WHERE rol = 'medico' ORDER BY nombre ASC`
    );
    return reply.send(medicos);
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.post('/medicos', async (request, reply) => {
  try {
    const { nombre, email, password } = request.body || {};

    if (!nombre || !email || !password) {
      return reply.code(400).send({ error: 'Nombre, correo y contraseña son obligatorios' });
    }

    const existente = await getOne(
      `SELECT id FROM usuarios WHERE email = $1`,
      [String(email).trim()]
    );

    if (existente) {
      return reply.code(400).send({ error: 'Ya existe un usuario con ese correo' });
    }

    const nuevo = await getOne(
      `INSERT INTO usuarios (nombre, email, password, rol)
       VALUES ($1, $2, $3, 'medico')
       RETURNING id, nombre, email, rol`,
      [String(nombre).trim(), String(email).trim(), String(password).trim()]
    );

    return reply.send({
      message: 'Médico creado correctamente',
      medico: nuevo,
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.put('/medicos/:id', async (request, reply) => {
  try {
    const { id } = request.params;
    const { nombre, email, password } = request.body || {};

    if (!nombre || !email) {
      return reply.code(400).send({ error: 'Nombre y correo son obligatorios' });
    }

    const existente = await getOne(
      `SELECT id FROM usuarios WHERE email = $1 AND id <> $2`,
      [String(email).trim(), Number(id)]
    );

    if (existente) {
      return reply.code(400).send({ error: 'Ya existe otro usuario con ese correo' });
    }

    let actualizado;

    if (password && String(password).trim() !== '') {
      actualizado = await getOne(
        `UPDATE usuarios
         SET nombre = $1, email = $2, password = $3
         WHERE id = $4 AND rol = 'medico'
         RETURNING id, nombre, email, rol`,
        [String(nombre).trim(), String(email).trim(), String(password).trim(), Number(id)]
      );
    } else {
      actualizado = await getOne(
        `UPDATE usuarios
         SET nombre = $1, email = $2
         WHERE id = $3 AND rol = 'medico'
         RETURNING id, nombre, email, rol`,
        [String(nombre).trim(), String(email).trim(), Number(id)]
      );
    }

    if (!actualizado) {
      return reply.code(404).send({ error: 'Médico no encontrado' });
    }

    return reply.send({
      message: 'Médico actualizado correctamente',
      medico: actualizado,
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.delete('/medicos/:id', async (request, reply) => {
  try {
    const { id } = request.params;

    const usadoEnCitas = await getOne(
      `SELECT COUNT(*)::int AS total
       FROM citas
       WHERE medico_id = $1 OR medico_realizo_id = $1`,
      [Number(id)]
    );

    if (Number(usadoEnCitas?.total || 0) > 0) {
      return reply.code(400).send({
        error: 'No se puede eliminar porque este médico ya está relacionado con citas',
      });
    }

    const eliminado = await getOne(
      `DELETE FROM usuarios WHERE id = $1 AND rol = 'medico' RETURNING id`,
      [Number(id)]
    );

    if (!eliminado) {
      return reply.code(404).send({ error: 'Médico no encontrado' });
    }

    return reply.send({ message: 'Médico eliminado correctamente' });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.get('/citas', async (_request, reply) => {
  try {
    const rows = await getAll(`
      SELECT
        c.*,
        m.nombre AS medico_nombre,
        mr.nombre AS medico_realizo_nombre
      FROM citas c
      LEFT JOIN usuarios m ON c.medico_id = m.id
      LEFT JOIN usuarios mr ON c.medico_realizo_id = mr.id
      ORDER BY c.fecha_hora ASC
    `);

    return reply.send(rows);
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.get('/citas/ejecutadas', async (_request, reply) => {
  try {
    const rows = await getAll(`
      SELECT
        c.*,
        mr.nombre AS medico_realizo_nombre
      FROM citas c
      LEFT JOIN usuarios mr ON c.medico_realizo_id = mr.id
      WHERE c.estado = 'realizada'
      ORDER BY c.fecha_hora DESC
    `);

    return reply.send(rows);
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.post('/citas', async (request, reply) => {
  try {
    const body = request.body || {};

    const paciente_nombre = String(body.paciente_nombre ?? '').trim();
    const telefono = String(body.telefono ?? '').trim();
    const fecha_hora = String(body.fecha_hora ?? '').trim();
    const direccion_manual = String(body.direccion_manual ?? '').trim();
    const direccion_mapa = String(body.direccion_mapa ?? '').trim();
    const lat = body.lat === '' || body.lat === undefined ? null : body.lat;
    const lng = body.lng === '' || body.lng === undefined ? null : body.lng;
    const medico_id = body.medico_id ? Number(body.medico_id) : 2;
    const created_by = body.created_by ? Number(body.created_by) : null;

    if (!paciente_nombre || !fecha_hora) {
      return reply.code(400).send({ error: 'Paciente y fecha son obligatorios' });
    }

    const nuevaCita = await getOne(
      `INSERT INTO citas (
        paciente_nombre, telefono, fecha_hora, direccion_manual, direccion_mapa, lat, lng,
        estado, medico_id, medico_realizo_id, created_by, notificado
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'programada', $8, NULL, $9, FALSE)
      RETURNING *`,
      [
        paciente_nombre,
        telefono,
        fecha_hora,
        direccion_manual,
        direccion_mapa,
        lat,
        lng,
        medico_id,
        created_by,
      ]
    );

    return reply.send({
      id: nuevaCita.id,
      message: 'Cita creada correctamente',
      cita: nuevaCita,
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.put('/citas/:id', async (request, reply) => {
  try {
    const { id } = request.params;
    const body = request.body || {};

    const paciente_nombre = String(body.paciente_nombre ?? '').trim();
    const telefono = String(body.telefono ?? '').trim();
    const fecha_hora = String(body.fecha_hora ?? '').trim();
    const direccion_manual = String(body.direccion_manual ?? '').trim();
    const direccion_mapa = String(body.direccion_mapa ?? '').trim();
    const lat = body.lat === '' || body.lat === undefined ? null : body.lat;
    const lng = body.lng === '' || body.lng === undefined ? null : body.lng;
    const estado = String(body.estado ?? 'programada').trim();
    const medico_id = body.medico_id ? Number(body.medico_id) : 2;

    if (!paciente_nombre || !fecha_hora) {
      return reply.code(400).send({ error: 'Paciente y fecha son obligatorios' });
    }

    const citaActualizada = await getOne(
      `UPDATE citas
       SET paciente_nombre = $1,
           telefono = $2,
           fecha_hora = $3,
           direccion_manual = $4,
           direccion_mapa = $5,
           lat = $6,
           lng = $7,
           estado = $8,
           medico_id = $9
       WHERE id = $10
       RETURNING *`,
      [
        paciente_nombre,
        telefono,
        fecha_hora,
        direccion_manual,
        direccion_mapa,
        lat,
        lng,
        estado,
        medico_id,
        Number(id),
      ]
    );

    if (!citaActualizada) {
      return reply.code(404).send({ error: 'Cita no encontrada' });
    }

    return reply.send({
      message: 'Cita actualizada correctamente',
      cita: citaActualizada,
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.put('/citas/:id/realizar', async (request, reply) => {
  try {
    const { id } = request.params;
    const { medico_realizo_id } = request.body || {};

    if (!medico_realizo_id) {
      return reply.code(400).send({ error: 'Debe seleccionar el médico que atendió' });
    }

    const cita = await getOne(
      `UPDATE citas
       SET estado = 'realizada', medico_realizo_id = $1
       WHERE id = $2
       RETURNING *`,
      [Number(medico_realizo_id), Number(id)]
    );

    if (!cita) {
      return reply.code(404).send({ error: 'Cita no encontrada' });
    }

    return reply.send({ message: 'Cita marcada como realizada', cita });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.delete('/citas/:id', async (request, reply) => {
  try {
    const { id } = request.params;

    const cita = await getOne(
      `DELETE FROM citas WHERE id = $1 RETURNING id`,
      [Number(id)]
    );

    if (!cita) {
      return reply.code(404).send({ error: 'Cita no encontrada' });
    }

    return reply.send({ message: 'Cita eliminada' });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.get('/dashboard-resumen', async (_request, reply) => {
  try {
    const now = dayjs().format('YYYY-MM-DD HH:mm:ss');

    const proximas = await getOne(
      `SELECT COUNT(*)::int AS total
       FROM citas
       WHERE estado = 'programada'
         AND fecha_hora >= $1::timestamp`,
      [now]
    );

    const realizadas = await getOne(
      `SELECT COUNT(*)::int AS total
       FROM citas
       WHERE estado = 'realizada'`
    );

    const citasPorMes = await getAll(`
      SELECT
        TO_CHAR(fecha_hora, 'MM') AS mes_num,
        CASE TO_CHAR(fecha_hora, 'MM')
          WHEN '01' THEN 'Ene'
          WHEN '02' THEN 'Feb'
          WHEN '03' THEN 'Mar'
          WHEN '04' THEN 'Abr'
          WHEN '05' THEN 'May'
          WHEN '06' THEN 'Jun'
          WHEN '07' THEN 'Jul'
          WHEN '08' THEN 'Ago'
          WHEN '09' THEN 'Sep'
          WHEN '10' THEN 'Oct'
          WHEN '11' THEN 'Nov'
          WHEN '12' THEN 'Dic'
        END AS mes,
        COUNT(*)::int AS total
      FROM citas
      GROUP BY TO_CHAR(fecha_hora, 'MM')
      ORDER BY mes_num
    `);

    const citasPorLugar = await getAll(`
      SELECT
        CASE
          WHEN direccion_mapa IS NOT NULL AND TRIM(direccion_mapa) <> '' THEN direccion_mapa
          WHEN direccion_manual IS NOT NULL AND TRIM(direccion_manual) <> '' THEN direccion_manual
          ELSE 'Sin ubicación'
        END AS lugar,
        COUNT(*)::int AS total
      FROM citas
      GROUP BY lugar
      ORDER BY total DESC
      LIMIT 5
    `);

    return reply.send({
      proximas: proximas?.total || 0,
      realizadas: realizadas?.total || 0,
      citasPorMes,
      citasPorLugar,
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.get('/citas/fecha/:fecha', async (request, reply) => {
  try {
    const { fecha } = request.params;

    const rows = await getAll(
      `SELECT
         c.*,
         m.nombre AS medico_nombre,
         mr.nombre AS medico_realizo_nombre
       FROM citas c
       LEFT JOIN usuarios m ON c.medico_id = m.id
       LEFT JOIN usuarios mr ON c.medico_realizo_id = mr.id
       WHERE c.fecha_hora::date = $1::date
       ORDER BY c.fecha_hora ASC`,
      [fecha]
    );

    return reply.send(rows);
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

const start = async () => {
  try {
    if (!process.env.DATABASE_URL) {
      throw new Error('Falta configurar DATABASE_URL en el archivo .env o en las variables de Railway');
    }

    //await initDB();

    const port = Number(process.env.PORT || 3000);
    await fastify.listen({ port, host: '0.0.0.0' });
    console.log(`🚀 Backend médico funcionando en puerto ${port} con PostgreSQL`);
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
};

process.on('SIGINT', async () => {
  await pool.end();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  await pool.end();
  process.exit(0);
});

start();
