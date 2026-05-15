-- Base de datos: clinica_v5
-- Motor: PostgreSQL
-- Ejecutar este archivo dentro de la base de datos ya creada.

CREATE TABLE IF NOT EXISTS usuarios (
  id SERIAL PRIMARY KEY,
  nombre VARCHAR(150) NOT NULL,
  email VARCHAR(150) UNIQUE NOT NULL,
  password VARCHAR(150) NOT NULL,
  rol VARCHAR(20) NOT NULL CHECK (rol IN ('admin', 'medico', 'secretaria', 'paciente'))
);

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
);

CREATE TABLE IF NOT EXISTS config (
  clave VARCHAR(100) PRIMARY KEY,
  valor INTEGER
);

INSERT INTO config (clave, valor)
VALUES ('dias_aviso', 1)
ON CONFLICT (clave) DO NOTHING;

INSERT INTO usuarios (id, nombre, email, password, rol)
VALUES
  (1, 'Administrador', 'admin@test.com', 'admin123', 'admin'),
  (2, 'Dr. House', 'medico@test.com', '12345', 'medico'),
  (3, 'Dra. María', 'maria@test.com', '12345', 'medico'),
  (4, 'Secretaria Ana', 'secretaria@test.com', '12345', 'secretaria')
ON CONFLICT (id) DO NOTHING;

-- Ajusta la secuencia para que los próximos registros no choquen con los ids insertados manualmente.
SELECT setval('usuarios_id_seq', COALESCE((SELECT MAX(id) FROM usuarios), 1), true);
SELECT setval('citas_id_seq', COALESCE((SELECT MAX(id) FROM citas), 1), true);
