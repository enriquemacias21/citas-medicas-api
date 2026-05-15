const fastify = require('fastify')({ logger: true });
const cors = require('@fastify/cors');
const sqlite3 = require('sqlite3').verbose();
const dayjs = require('dayjs');

fastify.register(cors, { origin: true });

const db = new sqlite3.Database('./clinica_v5.db');

function runAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve(this);
    });
  });
}

function getAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function allAsync(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

async function addColumnIfNotExists(table, column, definition) {
  try {
    const columns = await allAsync(`PRAGMA table_info(${table})`);
    const exists = columns.some((c) => c.name === column);
    if (!exists) {
      await runAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
  } catch (error) {
    console.log(`No se pudo validar/agregar columna ${column}:`, error.message);
  }
}

async function initDB() {
  await runAsync(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      rol TEXT CHECK(rol IN ('admin', 'medico', 'secretaria', 'paciente')) NOT NULL
    )
  `);

  await runAsync(`
    CREATE TABLE IF NOT EXISTS citas (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      paciente_nombre TEXT NOT NULL,
      telefono TEXT,
      fecha_hora TEXT NOT NULL,
      direccion_manual TEXT,
      direccion_mapa TEXT,
      lat REAL,
      lng REAL,
      estado TEXT DEFAULT 'programada',
      medico_id INTEGER,
      medico_realizo_id INTEGER,
      created_by INTEGER,
      notificado INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await addColumnIfNotExists('citas', 'telefono', 'TEXT');
  await addColumnIfNotExists('citas', 'direccion_manual', 'TEXT');
  await addColumnIfNotExists('citas', 'direccion_mapa', 'TEXT');
  await addColumnIfNotExists('citas', 'lat', 'REAL');
  await addColumnIfNotExists('citas', 'lng', 'REAL');
  await addColumnIfNotExists('citas', 'medico_realizo_id', 'INTEGER');

  await runAsync(`
    CREATE TABLE IF NOT EXISTS config (
      clave TEXT PRIMARY KEY,
      valor INTEGER
    )
  `);

  await runAsync(`INSERT OR IGNORE INTO config (clave, valor) VALUES ('dias_aviso', 1)`);

  await runAsync(`
    INSERT OR IGNORE INTO usuarios (id, nombre, email, password, rol)
    VALUES (1, 'Administrador', 'admin@test.com', 'admin123', 'admin')
  `);

  await runAsync(`
    INSERT OR IGNORE INTO usuarios (id, nombre, email, password, rol)
    VALUES (2, 'Dr. House', 'medico@test.com', '12345', 'medico')
  `);

  await runAsync(`
    INSERT OR IGNORE INTO usuarios (id, nombre, email, password, rol)
    VALUES (3, 'Dra. María', 'maria@test.com', '12345', 'medico')
  `);

  await runAsync(`
    INSERT OR IGNORE INTO usuarios (id, nombre, email, password, rol)
    VALUES (4, 'Secretaria Ana', 'secretaria@test.com', '12345', 'secretaria')
  `);
}

fastify.post('/login', async (request, reply) => {
  try {
    const { email, password } = request.body || {};

    if (!email || !password) {
      return reply.code(400).send({ error: 'Correo y contraseña son obligatorios' });
    }

    const user = await getAsync(
      `SELECT id, nombre, email, password, rol FROM usuarios WHERE email = ?`,
      [email]
    );

    if (!user || user.password !== password) {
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
    const medicos = await allAsync(
      `SELECT id, nombre, email FROM usuarios WHERE rol = 'medico' ORDER BY nombre ASC`
    );
    return reply.send(Array.isArray(medicos) ? medicos : []);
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

    const existente = await getAsync(
      `SELECT id FROM usuarios WHERE email = ?`,
      [String(email).trim()]
    );

    if (existente) {
      return reply.code(400).send({ error: 'Ya existe un usuario con ese correo' });
    }

    const result = await runAsync(
      `INSERT INTO usuarios (nombre, email, password, rol)
       VALUES (?, ?, ?, 'medico')`,
      [String(nombre).trim(), String(email).trim(), String(password).trim()]
    );

    const nuevo = await getAsync(
      `SELECT id, nombre, email, rol FROM usuarios WHERE id = ?`,
      [result.lastID]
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

    const existente = await getAsync(
      `SELECT id FROM usuarios WHERE email = ? AND id != ?`,
      [String(email).trim(), id]
    );

    if (existente) {
      return reply.code(400).send({ error: 'Ya existe otro usuario con ese correo' });
    }

    if (password && String(password).trim() !== '') {
      await runAsync(
        `UPDATE usuarios
         SET nombre = ?, email = ?, password = ?
         WHERE id = ? AND rol = 'medico'`,
        [String(nombre).trim(), String(email).trim(), String(password).trim(), id]
      );
    } else {
      await runAsync(
        `UPDATE usuarios
         SET nombre = ?, email = ?
         WHERE id = ? AND rol = 'medico'`,
        [String(nombre).trim(), String(email).trim(), id]
      );
    }

    const actualizado = await getAsync(
      `SELECT id, nombre, email, rol FROM usuarios WHERE id = ?`,
      [id]
    );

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

    const usadoEnCitas = await getAsync(
      `SELECT COUNT(*) AS total
       FROM citas
       WHERE medico_id = ? OR medico_realizo_id = ?`,
      [id, id]
    );

    if (Number(usadoEnCitas?.total || 0) > 0) {
      return reply.code(400).send({
        error: 'No se puede eliminar porque este médico ya está relacionado con citas',
      });
    }

    await runAsync(
      `DELETE FROM usuarios WHERE id = ? AND rol = 'medico'`,
      [id]
    );

    return reply.send({ message: 'Médico eliminado correctamente' });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});


fastify.get('/citas', async (_request, reply) => {
  try {
    const rows = await allAsync(`
      SELECT
        c.*,
        m.nombre AS medico_nombre,
        mr.nombre AS medico_realizo_nombre
      FROM citas c
      LEFT JOIN usuarios m ON c.medico_id = m.id
      LEFT JOIN usuarios mr ON c.medico_realizo_id = mr.id
      ORDER BY datetime(c.fecha_hora) ASC
    `);

    return reply.send(Array.isArray(rows) ? rows : []);
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.get('/citas/ejecutadas', async (_request, reply) => {
  try {
    const rows = await allAsync(`
      SELECT
        c.*,
        mr.nombre AS medico_realizo_nombre
      FROM citas c
      LEFT JOIN usuarios mr ON c.medico_realizo_id = mr.id
      WHERE c.estado = 'realizada'
      ORDER BY datetime(c.fecha_hora) DESC
    `);

    return reply.send(Array.isArray(rows) ? rows : []);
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
    const lat = body.lat ?? null;
    const lng = body.lng ?? null;
    const medico_id = body.medico_id || 2;
    const created_by = body.created_by ?? null;

    if (!paciente_nombre || !fecha_hora) {
      return reply.code(400).send({ error: 'Paciente y fecha son obligatorios' });
    }

    const result = await runAsync(
      `INSERT INTO citas (
        paciente_nombre, telefono, fecha_hora, direccion_manual, direccion_mapa, lat, lng,
        estado, medico_id, medico_realizo_id, created_by, notificado
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'programada', ?, NULL, ?, 0)`,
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

    const nuevaCita = await getAsync(`SELECT * FROM citas WHERE id = ?`, [result.lastID]);

    return reply.send({
      id: result.lastID,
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
    const lat = body.lat ?? null;
    const lng = body.lng ?? null;
    const estado = String(body.estado ?? 'programada').trim();
    const medico_id = body.medico_id || 2;

    if (!paciente_nombre || !fecha_hora) {
      return reply.code(400).send({ error: 'Paciente y fecha son obligatorios' });
    }

    await runAsync(
      `UPDATE citas
       SET paciente_nombre = ?,
           telefono = ?,
           fecha_hora = ?,
           direccion_manual = ?,
           direccion_mapa = ?,
           lat = ?,
           lng = ?,
           estado = ?,
           medico_id = ?
       WHERE id = ?`,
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
        id,
      ]
    );

    const citaActualizada = await getAsync(`SELECT * FROM citas WHERE id = ?`, [id]);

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

    await runAsync(
      `UPDATE citas
       SET estado = 'realizada',
           medico_realizo_id = ?
       WHERE id = ?`,
      [medico_realizo_id, id]
    );

    return reply.send({ message: 'Cita marcada como realizada' });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.delete('/citas/:id', async (request, reply) => {
  try {
    const { id } = request.params;
    await runAsync(`DELETE FROM citas WHERE id = ?`, [id]);
    return reply.send({ message: 'Cita eliminada' });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.get('/dashboard-resumen', async (_request, reply) => {
  try {
    const now = dayjs().format('YYYY-MM-DD HH:mm:ss');

    const proximas = await getAsync(
      `SELECT COUNT(*) AS total
       FROM citas
       WHERE estado = 'programada'
         AND datetime(fecha_hora) >= datetime(?)`,
      [now]
    );

    const realizadas = await getAsync(
      `SELECT COUNT(*) AS total
       FROM citas
       WHERE estado = 'realizada'`
    );

    const citasPorMes = await allAsync(`
      SELECT
        strftime('%m', fecha_hora) AS mes_num,
        CASE strftime('%m', fecha_hora)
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
        COUNT(*) AS total
      FROM citas
      GROUP BY strftime('%m', fecha_hora)
      ORDER BY mes_num
    `);

    const citasPorLugar = await allAsync(`
      SELECT
        CASE
          WHEN direccion_mapa IS NOT NULL AND trim(direccion_mapa) <> '' THEN direccion_mapa
          WHEN direccion_manual IS NOT NULL AND trim(direccion_manual) <> '' THEN direccion_manual
          ELSE 'Sin ubicación'
        END AS lugar,
        COUNT(*) AS total
      FROM citas
      GROUP BY lugar
      ORDER BY total DESC
      LIMIT 5
    `);

    return reply.send({
      proximas: proximas?.total || 0,
      realizadas: realizadas?.total || 0,
      citasPorMes: Array.isArray(citasPorMes) ? citasPorMes : [],
      citasPorLugar: Array.isArray(citasPorLugar) ? citasPorLugar : [],
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.get('/citas/fecha/:fecha', async (request, reply) => {
    const { fecha } = request.params;
    // Buscamos todas las citas que empiecen con esa fecha (ej. 2024-06-20)
    const query = `
        SELECT citas.*, usuarios.nombre as paciente_nombre 
        FROM citas 
        LEFT JOIN usuarios ON citas.paciente_id = usuarios.id
        WHERE fecha_hora LIKE ?
        ORDER BY fecha_hora ASC
    `;
    db.all(query, [`${fecha}%`], (err, rows) => {
        if (err) return reply.code(500).send(err);
        return reply.send(rows);
    });
    await reply;
});

const start = async () => {
  try {
    await initDB();
    await fastify.listen({ port: 3000, host: '0.0.0.0' });
    console.log('🚀 Backend médico funcionando en puerto 3000');
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
};

start();