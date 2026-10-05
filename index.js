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

async function registrarAuditoria(usuarioId, accion, pacienteId, entidad, detalle = {}) {
  try {
    await query(
      `INSERT INTO auditoria_clinica (usuario_id, paciente_id, accion, entidad, detalle, fecha_hora)
       VALUES ($1, $2, $3, $4, $5, NOW())`,
      [usuarioId || 1, pacienteId || null, accion, entidad, JSON.stringify(detalle)]
    );
  } catch (err) {
    console.error('Error registrando auditoria:', err.message);
  }
}

async function initDB() {
  console.log('Inicializando tablas de base de datos...');

  // 1. Usuarios
  await query(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id SERIAL PRIMARY KEY,
      nombre VARCHAR(150) NOT NULL,
      email VARCHAR(150) UNIQUE NOT NULL,
      password VARCHAR(150) NOT NULL,
      rol VARCHAR(20) NOT NULL CHECK (rol IN ('admin', 'medico', 'secretaria', 'paciente')),
      especialidad VARCHAR(100) DEFAULT 'Geriatría y Medicina General',
      telefono VARCHAR(50),
      registro_medico VARCHAR(50),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await query(`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS especialidad VARCHAR(100) DEFAULT 'Geriatría y Medicina General'`);
  await query(`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS telefono VARCHAR(50)`);
  await query(`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS registro_medico VARCHAR(50)`);
  await query(`ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP`);


  // 2. Pacientes
  await query(`
    CREATE TABLE IF NOT EXISTS pacientes (
      id SERIAL PRIMARY KEY,
      historia_numero VARCHAR(50) UNIQUE,
      dni VARCHAR(30) UNIQUE,
      nombres VARCHAR(100) NOT NULL,
      apellidos VARCHAR(100) NOT NULL,
      fecha_nacimiento DATE NOT NULL,
      sexo VARCHAR(20) DEFAULT 'Femenino',
      lugar_nacimiento VARCHAR(100),
      residencia VARCHAR(200),
      direccion VARCHAR(250),
      telefono VARCHAR(50),
      email VARCHAR(100),
      estado_civil VARCHAR(50),
      ocupacion_previa VARCHAR(150),
      escolaridad VARCHAR(100),
      informante VARCHAR(150),
      familiar_responsable VARCHAR(150),
      familiar_telefono VARCHAR(50),
      cuidadora VARCHAR(150),
      cuidadora_tiempo VARCHAR(100),
      cuidadora_telefono VARCHAR(50),
      tipo_vivienda VARCHAR(100) DEFAULT 'Casa propia',
      convivencia VARCHAR(150),
      hijos_vivos INTEGER DEFAULT 0,
      grupo_sanguineo VARCHAR(10),
      activo BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 3. Antecedentes (patológicos, quirúrgicos, alérgicos, hábitos, dispositivos)
  await query(`
    CREATE TABLE IF NOT EXISTS antecedentes_paciente (
      id SERIAL PRIMARY KEY,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE CASCADE,
      tipo VARCHAR(50) NOT NULL,
      titulo VARCHAR(250) NOT NULL,
      descripcion TEXT,
      fecha_evento VARCHAR(150),
      activo BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 4. Medicación habitual
  await query(`
    CREATE TABLE IF NOT EXISTS medicacion_habitual (
      id SERIAL PRIMARY KEY,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE CASCADE,
      medicamento VARCHAR(200) NOT NULL,
      principio_activo VARCHAR(200),
      concentracion VARCHAR(150),
      dosis VARCHAR(150),
      via VARCHAR(80) DEFAULT 'VO',
      frecuencia VARCHAR(150),
      horario VARCHAR(150),
      indicacion TEXT,
      activo BOOLEAN DEFAULT TRUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);


  // 5. Consultas médicas
  await query(`
    CREATE TABLE IF NOT EXISTS consultas (
      id SERIAL PRIMARY KEY,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE CASCADE,
      medico_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      fecha_hora TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      motivo_consulta TEXT NOT NULL,
      enfermedad_actual TEXT NOT NULL,
      -- Signos Vitales
      pa_sistolica INTEGER,
      pa_diastolica INTEGER,
      fc INTEGER,
      fr INTEGER,
      sato2 NUMERIC(5,2),
      temperatura NUMERIC(4,2),
      peso NUMERIC(5,2),
      talla NUMERIC(5,2),
      imc NUMERIC(5,2),
      glucosa NUMERIC(6,2),
      -- Examen Físico estructurado
      examen_general TEXT,
      cabeza_cuello TEXT,
      ojos_vision TEXT,
      boca_dentadura TEXT,
      cardiovascular TEXT,
      marcapasos_evidencia BOOLEAN DEFAULT FALSE,
      pulmonar TEXT,
      abdomen TEXT,
      aneurisma_palpable BOOLEAN DEFAULT FALSE,
      extremidades TEXT,
      neurologico TEXT,
      piel_anexos TEXT,
      -- Notas y Plan
      plan_terapeutico TEXT,
      indicaciones_no_farmacologicas TEXT,
      recomendaciones TEXT,
      proximo_control_fecha DATE,
      proximo_control_motivo VARCHAR(200),
      estado VARCHAR(30) DEFAULT 'finalizada', -- 'borrador', 'finalizada'
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 6. Valoraciones Geriátricas Integrales (VGI)
  await query(`
    CREATE TABLE IF NOT EXISTS valoraciones_geriatricas (
      id SERIAL PRIMARY KEY,
      consulta_id INTEGER REFERENCES consultas(id) ON DELETE CASCADE,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE CASCADE,
      fecha DATE NOT NULL DEFAULT CURRENT_DATE,
      -- Barthel (0-100)
      barthel_score INTEGER,
      barthel_interpretacion TEXT,
      barthel_detalles JSONB,
      -- Lawton y Brody (0-8)
      lawton_score INTEGER,
      lawton_interpretacion TEXT,
      lawton_detalles JSONB,
      -- Pfeiffer SPMSQ (0-10 errores)
      pfeiffer_errores INTEGER,
      pfeiffer_interpretacion TEXT,
      pfeiffer_detalles JSONB,
      -- Yesavage GDS-15 (0-15)
      yesavage_score INTEGER,
      yesavage_interpretacion TEXT,
      yesavage_detalles JSONB,
      -- Goldberg Ansiedad / Depresion
      goldberg_ansiedad_score INTEGER,
      goldberg_depresion_score INTEGER,
      goldberg_interpretacion TEXT,
      goldberg_detalles JSONB,
      -- Folstein Mini Mental / Otros
      minimental_score INTEGER,
      escala_social_observaciones TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await query(`ALTER TABLE valoraciones_geriatricas ALTER COLUMN barthel_interpretacion TYPE TEXT`);
  await query(`ALTER TABLE valoraciones_geriatricas ALTER COLUMN lawton_interpretacion TYPE TEXT`);
  await query(`ALTER TABLE valoraciones_geriatricas ALTER COLUMN pfeiffer_interpretacion TYPE TEXT`);
  await query(`ALTER TABLE valoraciones_geriatricas ALTER COLUMN yesavage_interpretacion TYPE TEXT`);
  await query(`ALTER TABLE valoraciones_geriatricas ALTER COLUMN goldberg_interpretacion TYPE TEXT`);


  // 7. Diagnósticos y Problemas Activos
  await query(`
    CREATE TABLE IF NOT EXISTS diagnosticos (
      id SERIAL PRIMARY KEY,
      consulta_id INTEGER REFERENCES consultas(id) ON DELETE CASCADE,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE CASCADE,
      codigo_cie VARCHAR(20),
      diagnostico VARCHAR(250) NOT NULL,
      tipo VARCHAR(50) DEFAULT 'definitivo', -- 'presuntivo', 'definitivo', 'cronico'
      es_problema_activo BOOLEAN DEFAULT TRUE,
      observaciones TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 8. Prescripciones y Recetas
  await query(`
    CREATE TABLE IF NOT EXISTS prescripciones (
      id SERIAL PRIMARY KEY,
      consulta_id INTEGER REFERENCES consultas(id) ON DELETE CASCADE,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE CASCADE,
      medicamento VARCHAR(150) NOT NULL,
      principio_activo VARCHAR(150),
      concentracion VARCHAR(100),
      dosis VARCHAR(100) NOT NULL,
      via VARCHAR(50) DEFAULT 'VO',
      frecuencia VARCHAR(100) NOT NULL,
      horario VARCHAR(100),
      duracion_dias INTEGER,
      indicaciones_toma TEXT,
      es_permanente BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 9. Conciliación Farmacológica
  await query(`
    CREATE TABLE IF NOT EXISTS conciliacion_farmacologica (
      id SERIAL PRIMARY KEY,
      consulta_id INTEGER REFERENCES consultas(id) ON DELETE CASCADE,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE CASCADE,
      medicamento_nombre VARCHAR(150) NOT NULL,
      estado_accion VARCHAR(50) NOT NULL, -- 'Mantener', 'Modificar', 'Suspender', 'Agregar'
      medicacion_anterior TEXT,
      nueva_indicacion TEXT,
      motivo_justificacion TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 10. Exámenes Complementarios y Solicitudes
  await query(`
    CREATE TABLE IF NOT EXISTS examenes_complementarios (
      id SERIAL PRIMARY KEY,
      consulta_id INTEGER REFERENCES consultas(id) ON DELETE SET NULL,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE CASCADE,
      tipo_examen VARCHAR(100) NOT NULL, -- 'Laboratorio', 'Imagen', 'Endoscopia', 'Cardiología', etc.
      nombre_examen VARCHAR(150) NOT NULL,
      resultado TEXT,
      valores_referencia VARCHAR(150),
      fecha_realizacion DATE,
      estado VARCHAR(50) DEFAULT 'realizado', -- 'solicitado', 'realizado', 'pendiente'
      archivo_url TEXT,
      observaciones TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 11. Interconsultas
  await query(`
    CREATE TABLE IF NOT EXISTS interconsultas (
      id SERIAL PRIMARY KEY,
      consulta_id INTEGER REFERENCES consultas(id) ON DELETE CASCADE,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE CASCADE,
      especialidad VARCHAR(100) NOT NULL,
      motivo TEXT NOT NULL,
      prioridad VARCHAR(50) DEFAULT 'Normal',
      estado VARCHAR(50) DEFAULT 'Solicitada',
      informe_respuesta TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 12. Auditoría Clínica
  await query(`
    CREATE TABLE IF NOT EXISTS auditoria_clinica (
      id SERIAL PRIMARY KEY,
      usuario_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE SET NULL,
      accion VARCHAR(150) NOT NULL,
      entidad VARCHAR(100) NOT NULL,
      detalle JSONB,
      fecha_hora TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 13. Citas (retrocompatible con app móvil)
  await query(`
    CREATE TABLE IF NOT EXISTS citas (
      id SERIAL PRIMARY KEY,
      paciente_id INTEGER REFERENCES pacientes(id) ON DELETE SET NULL,
      paciente_nombre VARCHAR(150) NOT NULL,
      telefono VARCHAR(50),
      fecha_hora TIMESTAMP NOT NULL,
      direccion_manual TEXT,
      direccion_mapa TEXT,
      lat NUMERIC(10, 7),
      lng NUMERIC(10, 7),
      estado VARCHAR(30) DEFAULT 'programada',
      motivo VARCHAR(200) DEFAULT 'Consulta de valoración geriátrica',
      medico_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      medico_realizo_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      created_by INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
      notificado BOOLEAN DEFAULT FALSE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await query(`ALTER TABLE citas ADD COLUMN IF NOT EXISTS paciente_id INTEGER REFERENCES pacientes(id) ON DELETE SET NULL`);
  await query(`ALTER TABLE citas ADD COLUMN IF NOT EXISTS motivo VARCHAR(200) DEFAULT 'Consulta médica'`);
  await query(`ALTER TABLE citas ADD COLUMN IF NOT EXISTS medico_realizo_id INTEGER REFERENCES usuarios(id) ON DELETE SET NULL`);
  await query(`ALTER TABLE citas ADD COLUMN IF NOT EXISTS notificado BOOLEAN DEFAULT FALSE`);


  // 14. Config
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

  // Usuarios iniciales
  await query(`
    INSERT INTO usuarios (id, nombre, email, password, rol, especialidad, registro_medico)
    VALUES
      (1, 'Dr. Darío Solórzano', 'admin@test.com', 'admin123', 'admin', 'Especialista en Geriatría y Gerontología', 'MSP-13098'),
      (2, 'Dr. Gregory House', 'medico@test.com', '12345', 'medico', 'Medicina Interna y Diagnóstico', 'MSP-14201'),
      (3, 'Dra. María Fernández', 'maria@test.com', '12345', 'medico', 'Geriatría Clínica', 'MSP-15890'),
      (4, 'Secretaria Ana López', 'secretaria@test.com', '12345', 'secretaria', 'Recepción y Gestión Clínica', 'ADM-01')
    ON CONFLICT (id) DO UPDATE 
    SET nombre = EXCLUDED.nombre, especialidad = EXCLUDED.especialidad
  `);

  await query(`SELECT setval('usuarios_id_seq', COALESCE((SELECT MAX(id) FROM usuarios), 1), true)`);

  // Verificamos si existe el paciente Agustina Rodriguez Malas
  const pacienteExistente = await getOne(`SELECT id FROM pacientes WHERE dni = '0912345678' OR (nombres = 'Agustina' AND apellidos = 'Rodríguez Malas')`);
  
  if (!pacienteExistente) {
    console.log('Sembrando datos clínicos completos de paciente Agustina Rodríguez Malas...');
    
    // Insertar Paciente Agustina
    const p = await getOne(`
      INSERT INTO pacientes (
        historia_numero, dni, nombres, apellidos, fecha_nacimiento, sexo,
        lugar_nacimiento, residencia, direccion, telefono, estado_civil,
        ocupacion_previa, escolaridad, informante, familiar_responsable, familiar_telefono,
        cuidadora, cuidadora_tiempo, cuidadora_telefono, tipo_vivienda, convivencia, hijos_vivos, grupo_sanguineo
      ) VALUES (
        'HC-2026-0001', '0912345678', 'Agustina', 'Rodríguez Malas', '1941-11-06', 'Femenino',
        'San Isidro', 'Paján', 'Calle Principal y 10 de Agosto, Paján', '0987654321', 'Viuda',
        'Quehaceres domésticos', 'Primaria incompleta - 2.º grado', 'Paciente e hijo', 'Demecio Sarria', '0981122334',
        'Maura Zorrilla', '3 semanas', '0995544332', 'Casa propia', 'Hijo y cuidadora', 7, 'O+'
      ) RETURNING id
    `);

    const pId = p.id;

    // Insertar Antecedentes
    const antecedentes = [
      { tipo: 'alergia', titulo: 'Alergias medicamentosas / alimentarias', descripcion: 'No refiere alergias conocidas.', activo: false },
      { tipo: 'patologico', titulo: 'Hipertensión arterial', descripcion: 'Control farmacológico crónico.', activo: true },
      { tipo: 'patologico', titulo: 'Dislipidemia', descripcion: 'En tratamiento.', activo: true },
      { tipo: 'patologico', titulo: 'Glaucoma bilateral y Ceguera', descripcion: 'Déficit visual severo bilateral.', activo: true },
      { tipo: 'patologico', titulo: 'Aneurisma de aorta abdominal', descripcion: 'Importante palpación en exploración.', activo: true },
      { tipo: 'patologico', titulo: 'Poliartrosis', descripcion: 'Dolores articulares generalizados crónicos.', activo: true },
      { tipo: 'patologico', titulo: 'Constipación crónica', descripcion: 'Episodios de constipación alternados con diarrea.', activo: true },
      { tipo: 'patologico', titulo: 'Infecciones urinarias recurrentes y Cistocele', descripcion: 'Incontinencia urinaria ocasional.', activo: true },
      { tipo: 'patologico', titulo: 'Migraña e Insomnio de mantenimiento', descripcion: 'Temblor no especificado.', activo: true },
      { tipo: 'patologico', titulo: 'Disfagia para sólidos y Asma bronquial en estudio', descripcion: 'Seguimiento por neumología.', activo: true },
      { tipo: 'patologico', titulo: 'Traumatismo craneoencefálico (TCE)', descripcion: 'Pérdida del conocimiento por golpe en juventud.', activo: false },
      { tipo: 'habito', titulo: 'Fumadora pasiva', descripcion: 'Exposición pasiva crónica.', activo: true },
      { tipo: 'exposicion', titulo: 'Exposición a carburante de biomasa', descripcion: 'Durante la juventud. Última exposición aprox. hace 25 años.', activo: true },
      { tipo: 'quirurgico', titulo: 'Colecistectomía', descripcion: 'Intervención quirúrgica previa.', fecha_evento: 'Hace 15 años', activo: true },
      { tipo: 'quirurgico', titulo: 'Cirugía de ambos ojos', descripcion: 'Intervenciones por cataratas / glaucoma.', fecha_evento: 'Hace 8 años', activo: true },
      { tipo: 'dispositivo', titulo: 'Marcapasos cardiaco definitivo', descripcion: 'Normofuncionante, ruidos rítmicos.', activo: true },
    ];

    for (const ant of antecedentes) {
      await query(
        `INSERT INTO antecedentes_paciente (paciente_id, tipo, titulo, descripcion, fecha_evento, activo)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [pId, ant.tipo, ant.titulo, ant.descripcion, ant.fecha_evento || null, ant.activo]
      );
    }

    // Insertar Medicación Habitual Inicial
    const medsHabituales = [
      { medicamento: 'Valcote', principio: 'Divalproato de sodio', conc: '500 mg', dosis: '1 comprimido', via: 'VO', frec: 'Cada 24 h', hor: 'PM', ind: 'Control neurológico' },
      { medicamento: 'Vasoactin', principio: 'Nimodipino', conc: '30 mg', dosis: '1 comprimido', via: 'VO', frec: 'Cada 24 h', hor: 'Mañana', ind: 'Vasodilatador cerebral' },
      { medicamento: 'Clopidogrel', principio: 'Clopidogrel', conc: '75 mg', dosis: '1 comprimido', via: 'VO', frec: 'Cada 24 h', hor: 'Almuerzo', ind: 'Antiagregante plaquetario' },
      { medicamento: 'Iltux HCT', principio: 'Olmesartán + Hidroclorotiazida', conc: '40/12,5 mg', dosis: '1 comprimido', via: 'VO', frec: 'Cada 24 h', hor: 'AM', ind: 'Antihipertensivo' },
      { medicamento: 'Nabila', principio: 'Nebivolol', conc: '5 mg', dosis: '1 comprimido', via: 'VO', frec: 'Cada 24 h', hor: 'PM', ind: 'Betabloqueante' },
    ];

    for (const m of medsHabituales) {
      await query(
        `INSERT INTO medicacion_habitual (paciente_id, medicamento, principio_activo, concentracion, dosis, via, frecuencia, horario, indicacion, activo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)`,
        [pId, m.medicamento, m.principio, m.conc, m.dosis, m.via, m.frec, m.hor, m.ind]
      );
    }

    // Insertar Consulta Inicial y Evoluciones
    const consulta1 = await getOne(`
      INSERT INTO consultas (
        paciente_id, medico_id, fecha_hora, motivo_consulta, enfermedad_actual,
        pa_sistolica, pa_diastolica, fc, fr, sato2, temperatura, peso, talla, imc, glucosa,
        examen_general, cabeza_cuello, ojos_vision, boca_dentadura, cardiovascular, marcapasos_evidencia,
        pulmonar, abdomen, aneurisma_palpable, extremidades, neurologico,
        plan_terapeutico, indicaciones_no_farmacologicas, recomendaciones, proximo_control_fecha, proximo_control_motivo, estado
      ) VALUES (
        $1, 1, '2026-10-04 15:30:00',
        'Manejo integral geriátrico y control periódico de paciente adulto mayor.',
        'Familiar refiere que desde hace aproximadamente 20 días presenta molestias abdominales, distensión abdominal y episodios de diarrea alternados con constipación. Hace aproximadamente un año se realizó endoscopia y colonoscopia sin evidenciar alteraciones relevantes.',
        130, 70, 62, 18, 99.0, 36.5, 58.0, 1.52, 25.10, 60.7,
        'Paciente despierta y consciente, sin agitación psicomotriz. Orientada en persona, desorientada en espacio y tiempo.',
        'Cabeza normocéfala, cuello móvil sin adenopatías palpables.',
        'Presencia de catarata senil bilateral. Antecedente de glaucoma bilateral y ceguera.',
        'Mucosas orales semihúmedas. Piezas dentales completas en regular estado.',
        'Ruidos cardiacos rítmicos y fonéticos, no se auscultan soplos. Se evidencia marcapasos.',
        TRUE,
        'Murmullo vesicular conservado. Crepitantes bibasales en ambos campos pulmonares.',
        'Abdomen blando y depresible, no doloroso a la palpación profunda. Se palpa aneurisma abdominal importante.',
        TRUE,
        'Extremidades inferiores sin edema, pulsos periféricos presentes y simétricos.',
        'Funciones superiores conservadas parcialmente para memoria remota, con alteración de memoria a corto plazo.',
        'Ajuste farmacológico por molestias digestivas y optimización integral geriátrica.',
        'Dieta fraccionada baja en grasas y azúcares simples, rica en fibra soluble. Hidratación adecuada (1.5L agua al día repartida). Asistencia permanente para deambulación y prevención de caídas. Higiene postural.',
        'Signos de alarma: dolor abdominal intenso súbito, pulsación abdominal dolorosa, pérdida de fuerza o dificultad respiratoria.',
        '2026-11-05', 'Control clínico post-tratamiento digestivo y evolución de escalas', 'finalizada'
      ) RETURNING id
    `, [pId]);

    const cId = consulta1.id;

    // Valoración Geriátrica Integral
    await query(`
      INSERT INTO valoraciones_geriatricas (
        consulta_id, paciente_id, fecha,
        barthel_score, barthel_interpretacion, barthel_detalles,
        lawton_score, lawton_interpretacion, lawton_detalles,
        pfeiffer_errores, pfeiffer_interpretacion, pfeiffer_detalles,
        yesavage_score, yesavage_interpretacion, yesavage_detalles,
        goldberg_ansiedad_score, goldberg_depresion_score, goldberg_interpretacion, goldberg_detalles,
        minimental_score, escala_social_observaciones
      ) VALUES (
        $1, $2, '2026-10-04',
        80, 'Dependencia leve a moderada (80/100). Incontinencia urinaria ocasional. Requiere ayuda para deambulación y escaleras.',
        '{"alimentacion": 10, "bano": 5, "vestido": 10, "aseo": 5, "deposicion": 10, "miccion": 5, "retrete": 10, "traslados": 15, "deambulacion": 5, "escaleras": 5}'::jsonb,
        4, 'Dependencia moderada (4/8). No realiza compras hace 2 años por ceguera, no cocina ni usa transporte independiente.',
        '{"telefono": 1, "compras": 0, "comida": 0, "casa": 1, "lavado": 0, "transporte": 0, "medicacion": 1, "finanzas": 1}'::jsonb,
        1, 'Sin deterioro cognitivo significativo (1 error con ajuste por primaria incompleta).',
        '{"errores": 1, "respuestas": {"fecha": true, "dia_semana": true, "lugar": true, "telefono": true, "edad": true, "nacimiento": true, "presidente_actual": true, "presidente_anterior": true, "apellido_madre": true, "restas": false}}'::jsonb,
        10, 'Depresión establecida (10/15 puntos).',
        '{"puntos": 10, "estado": "depresion_establecida"}'::jsonb,
        5, 4, 'Presencia de síntomas de ansiedad (5 pts) y depresión (4 pts).',
        '{"ansiedad": 5, "depresion": 4}'::jsonb,
        22, 'Vive en casa propia con hijo y cuidadora fija (Maura Zorrilla). 7 hijos vivos con buen soporte familiar.'
      )
    `, [cId, pId]);

    // Diagnósticos
    const diags = [
      { cie: 'I10', dx: 'Hipertensión arterial esencial', tipo: 'cronico' },
      { cie: 'E78.5', dx: 'Dislipidemia mixta', tipo: 'cronico' },
      { cie: 'H40.9', dx: 'Glaucoma bilateral no especificado', tipo: 'cronico' },
      { cie: 'H54.0', dx: 'Ceguera bilateral', tipo: 'cronico' },
      { cie: 'K59.0', dx: 'Constipación crónica', tipo: 'definitivo' },
      { cie: 'I71.4', dx: 'Aneurisma de la aorta abdominal sin mención de ruptura', tipo: 'definitivo' },
      { cie: 'M15.9', dx: 'Poliartrosis no especificada', tipo: 'cronico' },
      { cie: 'F41.2', dx: 'Trastorno mixto ansioso-depresivo', tipo: 'definitivo' },
    ];

    for (const d of diags) {
      await query(
        `INSERT INTO diagnosticos (consulta_id, paciente_id, codigo_cie, diagnostico, tipo, es_problema_activo)
         VALUES ($1, $2, $3, $4, $5, TRUE)`,
        [cId, pId, d.cie, d.dx, d.tipo]
      );
    }

    // Exámenes complementarios
    await query(`
      INSERT INTO examenes_complementarios (consulta_id, paciente_id, tipo_examen, nombre_examen, resultado, valores_referencia, fecha_realizacion, estado)
      VALUES 
        ($1, $2, 'Laboratorio', 'Glucosa en ayunas', '60.7 mg/dL', '70.0 - 100.0 mg/dL', '2026-10-02', 'realizado'),
        ($1, $2, 'Laboratorio', 'Hematocrito', '36.2 %', '37.0 - 47.0 %', '2026-10-02', 'realizado'),
        ($1, $2, 'Procedimiento', 'Endoscopia y Colonoscopia', 'Sin evidenciar alteraciones orgánicas relevantes.', 'Normal para la edad', '2025-09-15', 'realizado')
    `, [cId, pId]);

    // Prescripciones
    const prescripciones = [
      { med: 'Lextor', conc: '10 mg', dosis: '1 comprimido', via: 'VO', frec: 'Cada 24 h AM', dur: 30, ind: 'Tomar en la mañana con desayuno' },
      { med: 'Endial Digest', conc: 'Comprimidos', dosis: '1 comprimido', via: 'VO', frec: 'Antes del desayuno y merienda', dur: 15, ind: 'Tomar 20 min antes de comer' },
      { med: 'Gastro Fast', conc: 'Suspensión', dosis: '1 cucharada', via: 'VO', frec: 'Antes de cada comida', dur: 10, ind: 'Protector gástrico previo a alimentos' },
      { med: 'Mucilam', conc: 'Polvo', dosis: '1 medida en 100 ml', via: 'VO', frec: 'Cada día AM', dur: 30, ind: 'Disolver en agua tibia en ayunas para motilidad' },
      { med: 'Flocas B12', conc: 'Ampolla inyectable', dosis: '1 ampolla', via: 'IM', frec: 'Cada 72 horas', dur: 9, ind: 'Aplicación intramuscular por personal de enfermería' },
      { med: 'Bromuro de Ipratropio', conc: '20 mcg/puff', dosis: '1 puff', via: 'Inhalatoria', frec: 'Cada 8 horas', dur: 30, ind: 'Inhalación con aerocámara' },
      { med: 'Restural', conc: 'Cápsulas', dosis: '1 cápsula', via: 'VO', frec: 'Almuerzo', dur: 30, ind: 'Suplemento nutricional con comida' },
      { med: 'Rifaximina', conc: '550 mg', dosis: '1 comprimido', via: 'VO', frec: 'Cada 12 horas', dur: 7, ind: 'Antibiótico no absorbible para sobrecrecimiento bacteriano' }
    ];

    for (const pr of prescripciones) {
      await query(`
        INSERT INTO prescripciones (consulta_id, paciente_id, medicamento, principio_activo, concentracion, dosis, via, frecuencia, duracion_dias, indicaciones_toma)
        VALUES ($1, $2, $3, $3, $4, $5, $6, $7, $8, $9)
      `, [cId, pId, pr.med, pr.conc, pr.dosis, pr.via, pr.frec, pr.dur, pr.ind]);
    }

    // Conciliación Farmacológica
    const conciliaciones = [
      { med: 'Valcote 500 mg', accion: 'Mantener', ant: 'Valcote 500 mg VO cada 24h PM', nueva: 'Valcote 500 mg VO cada 24h PM', mot: 'Buen control neurológico crónico, se mantiene esquema.' },
      { med: 'Vasoactin', accion: 'Mantener', ant: 'Vasoactin VO cada 24h', nueva: 'Vasoactin VO cada 24h', mot: 'Continuar profilaxis cerebrovascular.' },
      { med: 'Clopidogrel 75 mg', accion: 'Suspender', ant: 'Clopidogrel 75 mg VO diario con almuerzo', nueva: 'Suspendido temporalmente', mot: 'Indicación médica por sospecha de microhemorragia digestiva oculta y aneurisma aórtico en seguimiento.' },
      { med: 'Iltux HCT 40/12.5 mg', accion: 'Mantener', ant: 'Iltux HCT 40/12.5 mg VO cada 24h', nueva: 'Iltux HCT 40/12.5 mg VO cada 24h', mot: 'Cifras tensionales en rango meta (130/70 mmHg).' },
      { med: 'Nabila 5 mg', accion: 'Mantener', ant: 'Nabila 5 mg VO cada 24h PM', nueva: 'Nabila 5 mg VO cada 24h PM', mot: 'FC 62 lpm adecuada.' },
      { med: 'Lextor 10 mg', accion: 'Agregar', ant: 'No tomaba', nueva: '1 comprimido VO cada 24h AM', mot: 'Manejo del componente ansioso-depresivo (Yesavage 10/15).' },
      { med: 'Rifaximina 550 mg', accion: 'Agregar', ant: 'No tomaba', nueva: '1 comprimido VO cada 12h por 7 días', mot: 'Sobrecrecimiento bacteriano y distensión abdominal alternante.' },
    ];

    for (const c of conciliaciones) {
      await query(`
        INSERT INTO conciliacion_farmacologica (consulta_id, paciente_id, medicamento_nombre, estado_accion, medicacion_anterior, nueva_indicacion, motivo_justificacion)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
      `, [cId, pId, c.med, c.accion, c.ant, c.nueva, c.mot]);
    }

    // Interconsultas
    await query(`
      INSERT INTO interconsultas (consulta_id, paciente_id, especialidad, motivo, prioridad, estado)
      VALUES 
        ($1, $2, 'Cirugía Vascular / Angiología', 'Evaluación y ecografía Doppler de aneurisma de aorta abdominal palpable.', 'Alta', 'Solicitada'),
        ($1, $2, 'Oftalmología', 'Control de glaucoma bilateral y evaluación de catarata senil.', 'Media', 'Solicitada')
    `, [cId, pId]);

    // Auditoría
    await registrarAuditoria(1, 'Creación de Historia Clínica Inicial y Valoración Geriátrica', pId, 'historia_clinica', { paciente: 'Agustina Rodríguez Malas', folio: 'HC-2026-0001' });
    await registrarAuditoria(1, 'Modificación de tratamiento: Suspensión de Clopidogrel 75mg', pId, 'conciliacion_farmacologica', { medicamento: 'Clopidogrel 75 mg', accion: 'Suspendido', motivo: 'Indicación médica por control digestivo y aneurisma' });

    // Crear cita sincronizada para seguimiento
    await query(`
      INSERT INTO citas (paciente_id, paciente_nombre, telefono, fecha_hora, direccion_manual, estado, motivo, medico_id, medico_realizo_id)
      VALUES 
        ($1, 'Agustina Rodríguez Malas', '0987654321', '2026-10-04 15:30:00', 'Calle Principal y 10 de Agosto, Paján', 'realizada', 'Consulta de Valoración Geriátrica Integral', 1, 1),
        ($1, 'Agustina Rodríguez Malas', '0987654321', '2026-11-05 10:00:00', 'Calle Principal y 10 de Agosto, Paján', 'programada', 'Control geriátrico y evolución de escalas', 1, NULL)
    `, [pId]);
  }

  // Sincronizar secuencias
  const tablesWithSeq = [
    'pacientes', 'antecedentes_paciente', 'medicacion_habitual', 'consultas',
    'valoraciones_geriatricas', 'diagnosticos', 'prescripciones',
    'conciliacion_farmacologica', 'examenes_complementarios', 'interconsultas',
    'auditoria_clinica', 'citas'
  ];

  for (const table of tablesWithSeq) {
    try {
      await query(`SELECT setval('${table}_id_seq', COALESCE((SELECT MAX(id) FROM ${table}), 1), true)`);
    } catch (e) {
      // ignore
    }
  }

  console.log('✅ Base de datos inicializada correctamente con esquema clínico geriátrico.');
}

/* =========================================================================
   RUTAS PRINCIPALES Y COMPATIBILIDAD
   ========================================================================= */

fastify.get('/', async () => {
  return {
    ok: true,
    sistema: 'Sistema de Gestión de Historias Clínicas, Valoración Geriátrica y Prescripción Médica',
    version: '2.0.0',
    tecnologias: 'Fastify + PostgreSQL + Vite Mantine UI',
  };
});

fastify.get('/health', async () => {
  const result = await getOne('SELECT NOW() AS fecha_servidor');
  return {
    ok: true,
    database: 'PostgreSQL',
    fecha_servidor: result?.fecha_servidor,
  };
});

// Autenticación
fastify.post('/login', async (request, reply) => {
  try {
    const { email, password } = request.body || {};
    if (!email || !password) {
      return reply.code(400).send({ error: 'Correo y contraseña son obligatorios' });
    }

    const user = await getOne(
      `SELECT id, nombre, email, password, rol, especialidad, registro_medico FROM usuarios WHERE email = $1`,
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
      especialidad: user.especialidad,
      registro_medico: user.registro_medico,
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

// Médicos y usuarios
fastify.get('/medicos', async (_request, reply) => {
  try {
    const medicos = await getAll(
      `SELECT id, nombre, email, rol, especialidad, registro_medico, telefono FROM usuarios WHERE rol IN ('medico', 'admin') ORDER BY nombre ASC`
    );
    return reply.send(medicos);
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.post('/medicos', async (request, reply) => {
  try {
    const { nombre, email, password, rol = 'medico', especialidad, registro_medico, telefono } = request.body || {};
    if (!nombre || !email || !password) {
      return reply.code(400).send({ error: 'Nombre, correo y contraseña son obligatorios' });
    }

    const existente = await getOne(`SELECT id FROM usuarios WHERE email = $1`, [String(email).trim()]);
    if (existente) {
      return reply.code(400).send({ error: 'Ya existe un usuario con ese correo' });
    }

    const nuevo = await getOne(
      `INSERT INTO usuarios (nombre, email, password, rol, especialidad, registro_medico, telefono)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, nombre, email, rol, especialidad, registro_medico, telefono`,
      [nombre.trim(), email.trim(), password.trim(), rol, especialidad || 'Geriatría', registro_medico || null, telefono || null]
    );

    await registrarAuditoria(1, 'Registro de nuevo profesional médico', null, 'usuarios', { nombre, email });
    return reply.send({ message: 'Profesional registrado con éxito', medico: nuevo });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

/* =========================================================================
   PACIENTES Y EXPEDIENTES CLÍNICOS
   ========================================================================= */

// Listar pacientes con búsqueda y cálculo de edad
fastify.get('/pacientes', async (request, reply) => {
  try {
    const { search = '', activo } = request.query || {};
    let sql = `
      SELECT 
        p.*,
        EXTRACT(YEAR FROM AGE(CURRENT_DATE, p.fecha_nacimiento))::int AS edad,
        (SELECT COUNT(*)::int FROM consultas WHERE paciente_id = p.id) AS total_consultas,
        (SELECT MAX(fecha_hora) FROM consultas WHERE paciente_id = p.id) AS ultima_consulta_fecha,
        (SELECT fecha_hora FROM citas WHERE paciente_id = p.id AND estado = 'programada' AND fecha_hora >= NOW() ORDER BY fecha_hora ASC LIMIT 1) AS proxima_cita_fecha
      FROM pacientes p
      WHERE 1=1
    `;
    const params = [];

    if (search && search.trim()) {
      params.push(`%${search.trim().toLowerCase()}%`);
      sql += ` AND (
        LOWER(p.nombres || ' ' || p.apellidos) LIKE $${params.length}
        OR LOWER(p.dni) LIKE $${params.length}
        OR LOWER(p.historia_numero) LIKE $${params.length}
      )`;
    }

    if (activo !== undefined) {
      params.push(activo === 'true' || activo === true);
      sql += ` AND p.activo = $${params.length}`;
    }

    sql += ` ORDER BY p.updated_at DESC, p.id DESC`;

    const rows = await getAll(sql, params);
    return reply.send(rows);
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

// Obtener detalle completo de un paciente e historia clínica
fastify.get('/pacientes/:id', async (request, reply) => {
  try {
    const { id } = request.params;
    const paciente = await getOne(
      `SELECT 
        p.*,
        EXTRACT(YEAR FROM AGE(CURRENT_DATE, p.fecha_nacimiento))::int AS edad
       FROM pacientes p
       WHERE p.id = $1`,
      [Number(id)]
    );

    if (!paciente) {
      return reply.code(404).send({ error: 'Paciente no encontrado' });
    }

    // Antecedentes
    const antecedentes = await getAll(
      `SELECT * FROM antecedentes_paciente WHERE paciente_id = $1 ORDER BY id ASC`,
      [Number(id)]
    );

    // Medicación habitual
    const medicacionHabitual = await getAll(
      `SELECT * FROM medicacion_habitual WHERE paciente_id = $1 AND activo = TRUE ORDER BY id ASC`,
      [Number(id)]
    );

    // Problemas activos
    const problemasActivos = await getAll(
      `SELECT * FROM diagnosticos WHERE paciente_id = $1 AND es_problema_activo = TRUE ORDER BY id DESC`,
      [Number(id)]
    );

    // Consultas históricas
    const consultas = await getAll(
      `SELECT c.*, u.nombre AS medico_nombre, u.especialidad AS medico_especialidad
       FROM consultas c
       LEFT JOIN usuarios u ON c.medico_id = u.id
       WHERE c.paciente_id = $1
       ORDER BY c.fecha_hora DESC`,
      [Number(id)]
    );

    // Valoraciones geriátricas para evolución longitudinal
    const valoraciones = await getAll(
      `SELECT vg.*, c.fecha_hora 
       FROM valoraciones_geriatricas vg
       LEFT JOIN consultas c ON vg.consulta_id = c.id
       WHERE vg.paciente_id = $1
       ORDER BY vg.fecha ASC, vg.id ASC`,
      [Number(id)]
    );

    // Exámenes complementarios
    const examenes = await getAll(
      `SELECT * FROM examenes_complementarios WHERE paciente_id = $1 ORDER BY fecha_realizacion DESC, id DESC`,
      [Number(id)]
    );

    // Prescripciones activas / recientes
    const prescripciones = await getAll(
      `SELECT pr.*, c.fecha_hora AS fecha_prescripcion
       FROM prescripciones pr
       LEFT JOIN consultas c ON pr.consulta_id = c.id
       WHERE pr.paciente_id = $1
       ORDER BY pr.id DESC`,
      [Number(id)]
    );

    // Conciliaciones
    const conciliaciones = await getAll(
      `SELECT cf.*, c.fecha_hora
       FROM conciliacion_farmacologica cf
       LEFT JOIN consultas c ON cf.consulta_id = c.id
       WHERE cf.paciente_id = $1
       ORDER BY cf.id DESC`,
      [Number(id)]
    );

    // Interconsultas
    const interconsultas = await getAll(
      `SELECT * FROM interconsultas WHERE paciente_id = $1 ORDER BY id DESC`,
      [Number(id)]
    );

    // Auditoría del paciente
    const auditoria = await getAll(
      `SELECT a.*, u.nombre AS usuario_nombre 
       FROM auditoria_clinica a
       LEFT JOIN usuarios u ON a.usuario_id = u.id
       WHERE a.paciente_id = $1
       ORDER BY a.fecha_hora DESC
       LIMIT 30`,
      [Number(id)]
    );

    return reply.send({
      paciente,
      antecedentes,
      medicacionHabitual,
      problemasActivos,
      consultas,
      valoraciones,
      examenes,
      prescripciones,
      conciliaciones,
      interconsultas,
      auditoria,
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

// Crear nuevo paciente e inicializar historia clínica única
fastify.post('/pacientes', async (request, reply) => {
  try {
    const body = request.body || {};
    const {
      dni, nombres, apellidos, fecha_nacimiento, sexo = 'Femenino',
      lugar_nacimiento, residencia, direccion, telefono, email, estado_civil,
      ocupacion_previa, escolaridad, informante, familiar_responsable, familiar_telefono,
      cuidadora, cuidadora_tiempo, cuidadora_telefono, tipo_vivienda, convivencia, hijos_vivos, grupo_sanguineo,
      antecedentes = [], medicacion_habitual = []
    } = body;

    if (!nombres || !apellidos || !fecha_nacimiento) {
      return reply.code(400).send({ error: 'Nombres, apellidos y fecha de nacimiento son obligatorios' });
    }

    // Generar correlativo de historia clínica única si no se envía
    const countTotal = await getOne(`SELECT COUNT(*)::int AS total FROM pacientes`);
    const folio = `HC-${dayjs().format('YYYY')}-${String((countTotal?.total || 0) + 1).padStart(4, '0')}`;

    const nuevoPaciente = await getOne(
      `INSERT INTO pacientes (
        historia_numero, dni, nombres, apellidos, fecha_nacimiento, sexo,
        lugar_nacimiento, residencia, direccion, telefono, email, estado_civil,
        ocupacion_previa, escolaridad, informante, familiar_responsable, familiar_telefono,
        cuidadora, cuidadora_tiempo, cuidadora_telefono, tipo_vivienda, convivencia, hijos_vivos, grupo_sanguineo
      ) VALUES (
        $1, $2, $3, $4, $5, $6,
        $7, $8, $9, $10, $11, $12,
        $13, $14, $15, $16, $17,
        $18, $19, $20, $21, $22, $23, $24
      ) RETURNING *`,
      [
        folio, dni || null, nombres.trim(), apellidos.trim(), fecha_nacimiento, sexo,
        lugar_nacimiento || null, residencia || null, direccion || null, telefono || null, email || null, estado_civil || null,
        ocupacion_previa || null, escolaridad || null, informante || null, familiar_responsable || null, familiar_telefono || null,
        cuidadora || null, cuidadora_tiempo || null, cuidadora_telefono || null, tipo_vivienda || 'Casa propia', convivencia || null,
        Number(hijos_vivos || 0), grupo_sanguineo || null
      ]
    );

    // Insertar antecedentes si fueron proporcionados
    if (Array.isArray(antecedentes) && antecedentes.length > 0) {
      for (const a of antecedentes) {
        if (a.titulo) {
          await query(
            `INSERT INTO antecedentes_paciente (paciente_id, tipo, titulo, descripcion, fecha_evento, activo)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [nuevoPaciente.id, a.tipo || 'patologico', a.titulo, a.descripcion || '', a.fecha_evento || null, a.activo !== false]
          );
        }
      }
    }

    // Insertar medicación habitual inicial si fue proporcionada
    if (Array.isArray(medicacion_habitual) && medicacion_habitual.length > 0) {
      for (const m of medicacion_habitual) {
        if (m.medicamento) {
          await query(
            `INSERT INTO medicacion_habitual (paciente_id, medicamento, principio_activo, concentracion, dosis, via, frecuencia, horario, indicacion, activo)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)`,
            [nuevoPaciente.id, m.medicamento, m.principio_activo || m.medicamento, m.concentracion || '', m.dosis || '', m.via || 'VO', m.frecuencia || '', m.horario || '', m.indicacion || '']
          );
        }
      }
    }

    await registrarAuditoria(1, 'Registro de nuevo paciente y apertura de Historia Clínica', nuevoPaciente.id, 'pacientes', {
      folio: nuevoPaciente.historia_numero,
      nombre: `${nuevoPaciente.nombres} ${nuevoPaciente.apellidos}`
    });

    return reply.send({
      message: 'Paciente registrado e Historia Clínica creada exitosamente',
      paciente: nuevoPaciente
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

// Actualizar datos del paciente
fastify.put('/pacientes/:id', async (request, reply) => {
  try {
    const { id } = request.params;
    const body = request.body || {};

    const pacienteActualizado = await getOne(
      `UPDATE pacientes
       SET dni = $1, nombres = $2, apellidos = $3, fecha_nacimiento = $4, sexo = $5,
           lugar_nacimiento = $6, residencia = $7, direccion = $8, telefono = $9, email = $10,
           estado_civil = $11, ocupacion_previa = $12, escolaridad = $13, informante = $14,
           familiar_responsable = $15, familiar_telefono = $16, cuidadora = $17, cuidadora_tiempo = $18,
           cuidadora_telefono = $19, tipo_vivienda = $20, convivencia = $21, hijos_vivos = $22,
           grupo_sanguineo = $23, updated_at = NOW()
       WHERE id = $24
       RETURNING *`,
      [
        body.dni || null, body.nombres?.trim(), body.apellidos?.trim(), body.fecha_nacimiento, body.sexo,
        body.lugar_nacimiento || null, body.residencia || null, body.direccion || null, body.telefono || null, body.email || null,
        body.estado_civil || null, body.ocupacion_previa || null, body.escolaridad || null, body.informante || null,
        body.familiar_responsable || null, body.familiar_telefono || null, body.cuidadora || null, body.cuidadora_tiempo || null,
        body.cuidadora_telefono || null, body.tipo_vivienda || null, body.convivencia || null, Number(body.hijos_vivos || 0),
        body.grupo_sanguineo || null, Number(id)
      ]
    );

    if (!pacienteActualizado) {
      return reply.code(404).send({ error: 'Paciente no encontrado' });
    }

    await registrarAuditoria(1, 'Actualización de datos generales del paciente', Number(id), 'pacientes', {
      nombre: `${pacienteActualizado.nombres} ${pacienteActualizado.apellidos}`
    });

    return reply.send({
      message: 'Paciente actualizado correctamente',
      paciente: pacienteActualizado
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

/* =========================================================================
   ANTECEDENTES Y MEDICACIÓN HABITUAL
   ========================================================================= */

fastify.post('/pacientes/:id/antecedentes', async (request, reply) => {
  try {
    const { id } = request.params;
    const { tipo, titulo, descripcion, fecha_evento, activo = true } = request.body || {};

    if (!titulo || !tipo) {
      return reply.code(400).send({ error: 'Tipo y título son obligatorios' });
    }

    const nuevo = await getOne(
      `INSERT INTO antecedentes_paciente (paciente_id, tipo, titulo, descripcion, fecha_evento, activo)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [Number(id), tipo, titulo, descripcion || '', fecha_evento || null, activo]
    );

    await registrarAuditoria(1, `Registro de antecedente (${tipo})`, Number(id), 'antecedentes_paciente', { titulo, tipo });
    return reply.send(nuevo);
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.delete('/antecedentes/:id', async (request, reply) => {
  try {
    const { id } = request.params;
    const ant = await getOne(`DELETE FROM antecedentes_paciente WHERE id = $1 RETURNING *`, [Number(id)]);
    if (ant) {
      await registrarAuditoria(1, `Eliminación de antecedente (${ant.tipo})`, ant.paciente_id, 'antecedentes_paciente', { titulo: ant.titulo });
    }
    return reply.send({ message: 'Antecedente eliminado' });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.post('/pacientes/:id/medicacion-habitual', async (request, reply) => {
  try {
    const { id } = request.params;
    const { medicamento, principio_activo, concentracion, dosis, via, frecuencia, horario, indicacion } = request.body || {};

    if (!medicamento) {
      return reply.code(400).send({ error: 'Nombre de medicamento es obligatorio' });
    }

    const nuevo = await getOne(
      `INSERT INTO medicacion_habitual (paciente_id, medicamento, principio_activo, concentracion, dosis, via, frecuencia, horario, indicacion, activo)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, TRUE)
       RETURNING *`,
      [Number(id), medicamento, principio_activo || medicamento, concentracion || '', dosis || '', via || 'VO', frecuencia || '', horario || '', indicacion || '']
    );

    await registrarAuditoria(1, 'Registro de medicación habitual', Number(id), 'medicacion_habitual', { medicamento, dosis, frecuencia });
    return reply.send(nuevo);
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

fastify.delete('/medicacion-habitual/:id', async (request, reply) => {
  try {
    const { id } = request.params;
    const med = await getOne(`DELETE FROM medicacion_habitual WHERE id = $1 RETURNING *`, [Number(id)]);
    if (med) {
      await registrarAuditoria(1, 'Eliminación de medicación habitual', med.paciente_id, 'medicacion_habitual', { medicamento: med.medicamento });
    }
    return reply.send({ message: 'Medicación eliminada' });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

/* =========================================================================
   NUEVA CONSULTA MÉDICA GERIÁTRICA INTEGRAL Y FLUJO COMPLETO
   ========================================================================= */

// Registrar consulta médica completa con VGI, Diagnósticos, Plan, Receta y Conciliación
fastify.post('/consultas', async (request, reply) => {
  try {
    const body = request.body || {};
    const {
      paciente_id,
      medico_id = 1,
      fecha_hora = dayjs().format('YYYY-MM-DD HH:mm:ss'),
      motivo_consulta,
      enfermedad_actual,
      // Signos Vitales
      pa_sistolica, pa_diastolica, fc, fr, sato2, temperatura, peso, talla, imc, glucosa,
      // Examen Físico
      examen_general, cabeza_cuello, ojos_vision, boca_dentadura, cardiovascular,
      marcapasos_evidencia = false, pulmonar, abdomen, aneurisma_palpable = false,
      extremidades, neurologico, piel_anexos,
      // Plan
      plan_terapeutico, indicaciones_no_farmacologicas, recomendaciones,
      proximo_control_fecha, proximo_control_motivo,
      // Subcomponentes integrados en la consulta
      valoracion_geriatrica,
      diagnosticos = [],
      prescripciones = [],
      conciliaciones = [],
      examenes_complementarios = [],
      interconsultas = []
    } = body;

    if (!paciente_id || !motivo_consulta || !enfermedad_actual) {
      return reply.code(400).send({ error: 'Paciente, motivo de consulta y enfermedad actual son obligatorios' });
    }

    // 1. Guardar Consulta
    const consulta = await getOne(
      `INSERT INTO consultas (
        paciente_id, medico_id, fecha_hora, motivo_consulta, enfermedad_actual,
        pa_sistolica, pa_diastolica, fc, fr, sato2, temperatura, peso, talla, imc, glucosa,
        examen_general, cabeza_cuello, ojos_vision, boca_dentadura, cardiovascular, marcapasos_evidencia,
        pulmonar, abdomen, aneurisma_palpable, extremidades, neurologico, piel_anexos,
        plan_terapeutico, indicaciones_no_farmacologicas, recomendaciones,
        proximo_control_fecha, proximo_control_motivo, estado
      ) VALUES (
        $1, $2, $3, $4, $5,
        $6, $7, $8, $9, $10, $11, $12, $13, $14, $15,
        $16, $17, $18, $19, $20, $21,
        $22, $23, $24, $25, $26, $27,
        $28, $29, $30,
        $31, $32, 'finalizada'
      ) RETURNING *`,
      [
        Number(paciente_id), Number(medico_id), fecha_hora, motivo_consulta, enfermedad_actual,
        pa_sistolica || null, pa_diastolica || null, fc || null, fr || null, sato2 || null, temperatura || null, peso || null, talla || null, imc || null, glucosa || null,
        examen_general || null, cabeza_cuello || null, ojos_vision || null, boca_dentadura || null, cardiovascular || null, Boolean(marcapasos_evidencia),
        pulmonar || null, abdomen || null, Boolean(aneurisma_palpable), extremidades || null, neurologico || null, piel_anexos || null,
        plan_terapeutico || null, indicaciones_no_farmacologicas || null, recomendaciones || null,
        proximo_control_fecha || null, proximo_control_motivo || null
      ]
    );

    const cId = consulta.id;

    // 2. Guardar Valoración Geriátrica Integral si se proporcionó
    if (valoracion_geriatrica) {
      await query(
        `INSERT INTO valoraciones_geriatricas (
          consulta_id, paciente_id, fecha,
          barthel_score, barthel_interpretacion, barthel_detalles,
          lawton_score, lawton_interpretacion, lawton_detalles,
          pfeiffer_errores, pfeiffer_interpretacion, pfeiffer_detalles,
          yesavage_score, yesavage_interpretacion, yesavage_detalles,
          goldberg_ansiedad_score, goldberg_depresion_score, goldberg_interpretacion, goldberg_detalles,
          minimental_score, escala_social_observaciones
        ) VALUES (
          $1, $2, CURRENT_DATE,
          $3, $4, $5,
          $6, $7, $8,
          $9, $10, $11,
          $12, $13, $14,
          $15, $16, $17, $18,
          $19, $20
        )`,
        [
          cId, Number(paciente_id),
          valoracion_geriatrica.barthel_score || null, valoracion_geriatrica.barthel_interpretacion || null, JSON.stringify(valoracion_geriatrica.barthel_detalles || {}),
          valoracion_geriatrica.lawton_score || null, valoracion_geriatrica.lawton_interpretacion || null, JSON.stringify(valoracion_geriatrica.lawton_detalles || {}),
          valoracion_geriatrica.pfeiffer_errores !== undefined ? valoracion_geriatrica.pfeiffer_errores : null, valoracion_geriatrica.pfeiffer_interpretacion || null, JSON.stringify(valoracion_geriatrica.pfeiffer_detalles || {}),
          valoracion_geriatrica.yesavage_score !== undefined ? valoracion_geriatrica.yesavage_score : null, valoracion_geriatrica.yesavage_interpretacion || null, JSON.stringify(valoracion_geriatrica.yesavage_detalles || {}),
          valoracion_geriatrica.goldberg_ansiedad_score !== undefined ? valoracion_geriatrica.goldberg_ansiedad_score : null,
          valoracion_geriatrica.goldberg_depresion_score !== undefined ? valoracion_geriatrica.goldberg_depresion_score : null,
          valoracion_geriatrica.goldberg_interpretacion || null, JSON.stringify(valoracion_geriatrica.goldberg_detalles || {}),
          valoracion_geriatrica.minimental_score || null, valoracion_geriatrica.escala_social_observaciones || null
        ]
      );
    }

    // 3. Guardar Diagnósticos
    if (Array.isArray(diagnosticos) && diagnosticos.length > 0) {
      for (const d of diagnosticos) {
        if (d.diagnostico) {
          await query(
            `INSERT INTO diagnosticos (consulta_id, paciente_id, codigo_cie, diagnostico, tipo, es_problema_activo, observaciones)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [cId, Number(paciente_id), d.codigo_cie || null, d.diagnostico, d.tipo || 'definitivo', d.es_problema_activo !== false, d.observaciones || '']
          );
        }
      }
    }

    // 4. Guardar Prescripciones (Receta Médica)
    if (Array.isArray(prescripciones) && prescripciones.length > 0) {
      for (const pr of prescripciones) {
        if (pr.medicamento) {
          await query(
            `INSERT INTO prescripciones (consulta_id, paciente_id, medicamento, principio_activo, concentracion, dosis, via, frecuencia, horario, duracion_dias, indicaciones_toma, es_permanente)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [
              cId, Number(paciente_id), pr.medicamento, pr.principio_activo || pr.medicamento, pr.concentracion || '',
              pr.dosis || '1 comprimido', pr.via || 'VO', pr.frecuencia || 'Cada 24 h', pr.horario || '',
              pr.duracion_dias ? Number(pr.duracion_dias) : null, pr.indicaciones_toma || '', Boolean(pr.es_permanente)
            ]
          );
        }
      }
    }

    // 5. Guardar Conciliación Farmacológica
    if (Array.isArray(conciliaciones) && conciliaciones.length > 0) {
      for (const cf of conciliaciones) {
        if (cf.medicamento_nombre) {
          await query(
            `INSERT INTO conciliacion_farmacologica (consulta_id, paciente_id, medicamento_nombre, estado_accion, medicacion_anterior, nueva_indicacion, motivo_justificacion)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [cId, Number(paciente_id), cf.medicamento_nombre, cf.estado_accion || 'Mantener', cf.medicacion_anterior || '', cf.nueva_indicacion || '', cf.motivo_justificacion || '']
          );
        }
      }
    }

    // 6. Exámenes complementarios
    if (Array.isArray(examenes_complementarios) && examenes_complementarios.length > 0) {
      for (const ex of examenes_complementarios) {
        if (ex.nombre_examen) {
          await query(
            `INSERT INTO examenes_complementarios (consulta_id, paciente_id, tipo_examen, nombre_examen, resultado, valores_referencia, fecha_realizacion, estado, observaciones)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
            [cId, Number(paciente_id), ex.tipo_examen || 'Laboratorio', ex.nombre_examen, ex.resultado || null, ex.valores_referencia || null, ex.fecha_realizacion || dayjs().format('YYYY-MM-DD'), ex.estado || 'realizado', ex.observaciones || null]
          );
        }
      }
    }

    // 7. Interconsultas
    if (Array.isArray(interconsultas) && interconsultas.length > 0) {
      for (const ic of interconsultas) {
        if (ic.especialidad) {
          await query(
            `INSERT INTO interconsultas (consulta_id, paciente_id, especialidad, motivo, prioridad, estado)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [cId, Number(paciente_id), ic.especialidad, ic.motivo || '', ic.prioridad || 'Normal', ic.estado || 'Solicitada']
          );
        }
      }
    }

    // 8. Si se definió próximo control, programar cita automáticamente
    if (proximo_control_fecha) {
      const pac = await getOne(`SELECT nombres, apellidos, telefono, direccion FROM pacientes WHERE id = $1`, [Number(paciente_id)]);
      await query(
        `INSERT INTO citas (paciente_id, paciente_nombre, telefono, fecha_hora, direccion_manual, estado, motivo, medico_id)
         VALUES ($1, $2, $3, $4, $5, 'programada', $6, $7)`,
        [
          Number(paciente_id), `${pac.nombres} ${pac.apellidos}`, pac.telefono,
          `${proximo_control_fecha} 10:00:00`, pac.direccion || 'Consultorio',
          proximo_control_motivo || 'Control geriátrico programado', Number(medico_id)
        ]
      );
    }

    // Registrar en Auditoría
    const pacInfo = await getOne(`SELECT nombres, apellidos, historia_numero FROM pacientes WHERE id = $1`, [Number(paciente_id)]);
    await registrarAuditoria(Number(medico_id), 'Registro y Cierre de Consulta Médica Geriátrica', Number(paciente_id), 'consultas', {
      consulta_id: cId,
      paciente: `${pacInfo.nombres} ${pacInfo.apellidos}`,
      folio: pacInfo.historia_numero,
      diagnosticos_total: diagnosticos.length,
      prescripciones_total: prescripciones.length
    });

    return reply.send({
      message: 'Consulta médica geriátrica guardada con éxito',
      consulta_id: cId,
      consulta
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

// Obtener detalle de una consulta específica
fastify.get('/consultas/:id', async (request, reply) => {
  try {
    const { id } = request.params;
    const consulta = await getOne(
      `SELECT c.*, p.nombres AS paciente_nombres, p.apellidos AS paciente_apellidos, p.dni AS paciente_dni,
              p.historia_numero, p.fecha_nacimiento, p.sexo, p.telefono AS paciente_telefono, p.direccion AS paciente_direccion,
              EXTRACT(YEAR FROM AGE(CURRENT_DATE, p.fecha_nacimiento))::int AS paciente_edad,
              u.nombre AS medico_nombre, u.especialidad AS medico_especialidad, u.registro_medico
       FROM consultas c
       JOIN pacientes p ON c.paciente_id = p.id
       LEFT JOIN usuarios u ON c.medico_id = u.id
       WHERE c.id = $1`,
      [Number(id)]
    );

    if (!consulta) {
      return reply.code(404).send({ error: 'Consulta no encontrada' });
    }

    const valoracion = await getOne(
      `SELECT * FROM valoraciones_geriatricas WHERE consulta_id = $1`,
      [Number(id)]
    );

    const diagnosticos = await getAll(
      `SELECT * FROM diagnosticos WHERE consulta_id = $1 ORDER BY id ASC`,
      [Number(id)]
    );

    const prescripciones = await getAll(
      `SELECT * FROM prescripciones WHERE consulta_id = $1 ORDER BY id ASC`,
      [Number(id)]
    );

    const conciliaciones = await getAll(
      `SELECT * FROM conciliacion_farmacologica WHERE consulta_id = $1 ORDER BY id ASC`,
      [Number(id)]
    );

    const examenes = await getAll(
      `SELECT * FROM examenes_complementarios WHERE consulta_id = $1 ORDER BY id ASC`,
      [Number(id)]
    );

    const interconsultas = await getAll(
      `SELECT * FROM interconsultas WHERE consulta_id = $1 ORDER BY id ASC`,
      [Number(id)]
    );

    return reply.send({
      consulta,
      valoracion,
      diagnosticos,
      prescripciones,
      conciliaciones,
      examenes,
      interconsultas,
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

/* =========================================================================
   RECETAS MÉDICAS Y DOCUMENTOS IMPRIMIBLES
   ========================================================================= */

fastify.get('/recetas/:consulta_id', async (request, reply) => {
  try {
    const { consulta_id } = request.params;

    const consulta = await getOne(
      `SELECT c.id, c.fecha_hora, c.indicaciones_no_farmacologicas, c.recomendaciones, c.proximo_control_fecha,
              p.nombres, p.apellidos, p.dni, p.historia_numero, p.fecha_nacimiento, p.sexo,
              EXTRACT(YEAR FROM AGE(CURRENT_DATE, p.fecha_nacimiento))::int AS edad,
              u.nombre AS medico_nombre, u.especialidad AS medico_especialidad, u.registro_medico, u.telefono AS medico_telefono
       FROM consultas c
       JOIN pacientes p ON c.paciente_id = p.id
       LEFT JOIN usuarios u ON c.medico_id = u.id
       WHERE c.id = $1`,
      [Number(consulta_id)]
    );

    if (!consulta) {
      return reply.code(404).send({ error: 'Consulta no encontrada' });
    }

    const medicamentos = await getAll(
      `SELECT * FROM prescripciones WHERE consulta_id = $1 ORDER BY id ASC`,
      [Number(consulta_id)]
    );

    const diagnosticos = await getAll(
      `SELECT codigo_cie, diagnostico FROM diagnosticos WHERE consulta_id = $1 ORDER BY id ASC`,
      [Number(consulta_id)]
    );

    return reply.send({
      consulta,
      medicamentos,
      diagnosticos
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

/* =========================================================================
   AUDITORÍA GENERAL Y TRAZABILIDAD
   ========================================================================= */

fastify.get('/auditoria', async (request, reply) => {
  try {
    const { limit = 50, paciente_id } = request.query || {};
    let sql = `
      SELECT a.*, u.nombre AS usuario_nombre, u.rol AS usuario_rol,
             p.nombres AS paciente_nombres, p.apellidos AS paciente_apellidos, p.historia_numero
      FROM auditoria_clinica a
      LEFT JOIN usuarios u ON a.usuario_id = u.id
      LEFT JOIN pacientes p ON a.paciente_id = p.id
      WHERE 1=1
    `;
    const params = [];

    if (paciente_id) {
      params.push(Number(paciente_id));
      sql += ` AND a.paciente_id = $${params.length}`;
    }

    sql += ` ORDER BY a.fecha_hora DESC LIMIT $${params.length + 1}`;
    params.push(Number(limit));

    const rows = await getAll(sql, params);
    return reply.send(rows);
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

/* =========================================================================
   DASHBOARD Y ESTADÍSTICAS GERIÁTRICAS
   ========================================================================= */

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

    const totalPacientes = await getOne(
      `SELECT COUNT(*)::int AS total FROM pacientes WHERE activo = TRUE`
    );

    const totalConsultas = await getOne(
      `SELECT COUNT(*)::int AS total FROM consultas`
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
          ELSE 'Consultorio Principal'
        END AS lugar,
        COUNT(*)::int AS total
      FROM citas
      GROUP BY lugar
      ORDER BY total DESC
      LIMIT 5
    `);

    const ultimosPacientes = await getAll(`
      SELECT p.id, p.historia_numero, p.nombres, p.apellidos, p.dni, p.fecha_nacimiento,
             EXTRACT(YEAR FROM AGE(CURRENT_DATE, p.fecha_nacimiento))::int AS edad,
             p.cuidadora, p.telefono, p.created_at
      FROM pacientes p
      ORDER BY p.id DESC
      LIMIT 5
    `);

    const problemasFrecuentes = await getAll(`
      SELECT diagnostico, COUNT(*)::int AS total
      FROM diagnosticos
      GROUP BY diagnostico
      ORDER BY total DESC
      LIMIT 6
    `);

    return reply.send({
      proximas: proximas?.total || 0,
      realizadas: realizadas?.total || 0,
      totalPacientes: totalPacientes?.total || 0,
      totalConsultas: totalConsultas?.total || 0,
      citasPorMes,
      citasPorLugar,
      ultimosPacientes,
      problemasFrecuentes
    });
  } catch (error) {
    return reply.code(500).send({ error: error.message });
  }
});

/* =========================================================================
   CITAS (COMPATIBILIDAD CON CLINICA APP MÓVIL)
   ========================================================================= */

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
    const medico_id = body.medico_id ? Number(body.medico_id) : 1;
    const paciente_id = body.paciente_id ? Number(body.paciente_id) : null;
    const motivo = body.motivo || 'Consulta médica general';

    if (!paciente_nombre || !fecha_hora) {
      return reply.code(400).send({ error: 'Paciente y fecha son obligatorios' });
    }

    const nuevaCita = await getOne(
      `INSERT INTO citas (
        paciente_id, paciente_nombre, telefono, fecha_hora, direccion_manual, direccion_mapa, lat, lng,
        estado, motivo, medico_id, medico_realizo_id, created_by, notificado
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'programada', $9, $10, NULL, NULL, FALSE)
      RETURNING *`,
      [
        paciente_id,
        paciente_nombre,
        telefono,
        fecha_hora,
        direccion_manual,
        direccion_mapa,
        lat,
        lng,
        motivo,
        medico_id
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
    const medico_id = body.medico_id ? Number(body.medico_id) : 1;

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
    const cita = await getOne(`DELETE FROM citas WHERE id = $1 RETURNING id`, [Number(id)]);
    if (!cita) {
      return reply.code(404).send({ error: 'Cita no encontrada' });
    }
    return reply.send({ message: 'Cita eliminada' });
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

/* =========================================================================
   ARRANQUE DEL SERVIDOR
   ========================================================================= */

const start = async () => {
  try {
    if (!process.env.DATABASE_URL) {
      throw new Error('Falta configurar DATABASE_URL en el archivo .env');
    }

    await initDB();

    const port = Number(process.env.PORT || 3000);
    await fastify.listen({ port, host: '0.0.0.0' });
    console.log(`🚀 Backend clínico y geriátrico funcionando en http://localhost:${port} con PostgreSQL`);
  } catch (err) {
    console.error('Error al iniciar el servidor:', err);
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
