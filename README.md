# Backend Clínica - Fastify + PostgreSQL

## 1. Instalar dependencias

```bash
npm install
```

## 2. Crear base local en PostgreSQL

Entra a PostgreSQL y crea la base:

```sql
CREATE DATABASE clinica_v5;
```

## 3. Configurar variables

Copia el archivo de ejemplo:

```bash
cp .env.example .env
```

Edita `.env` según tu usuario y clave de PostgreSQL local:

```env
PORT=3000
DATABASE_URL=postgresql://postgres:admin123@localhost:5432/clinica_v5
```

## 4. Crear tablas e insertar datos iniciales

```bash
psql "postgresql://postgres:admin123@localhost:5432/clinica_v5" -f schema.sql
```

También puedes no ejecutar el SQL manualmente, porque `index.js` crea las tablas e inserta los usuarios iniciales cuando inicia.

## 5. Ejecutar backend local

```bash
npm run dev
```

O:

```bash
npm start
```

## 6. Probar endpoints

```bash
curl http://localhost:3000/health
```

Login de prueba:

```json
{
  "email": "admin@test.com",
  "password": "admin123"
}
```

Endpoint:

```txt
POST http://localhost:3000/login
```

## 7. Usuarios iniciales

| Rol | Correo | Clave |
|---|---|---|
| Admin | admin@test.com | admin123 |
| Médico | medico@test.com | 12345 |
| Médico | maria@test.com | 12345 |
| Secretaria | secretaria@test.com | 12345 |

## 8. Railway

En Railway debes crear un servicio PostgreSQL y luego copiar la variable `DATABASE_URL` al servicio del backend.

Comando de inicio:

```bash
npm start
```

Railway normalmente asigna automáticamente la variable `PORT`, por eso el backend usa:

```js
process.env.PORT || 3000
```
