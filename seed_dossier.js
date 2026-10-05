require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  try {
    const pac = await pool.query(`SELECT id FROM pacientes WHERE dni = '0912345678' OR nombres = 'Agustina' LIMIT 1`);
    if (pac.rows.length === 0) {
      console.log('Paciente no encontrado');
      return;
    }
    const pId = pac.rows[0].id;

    // Verificar si tiene consulta
    let c = await pool.query(`SELECT id FROM consultas WHERE paciente_id = $1 ORDER BY id DESC LIMIT 1`, [pId]);
    let cId;
    if (c.rows.length === 0) {
      const nuevaC = await pool.query(`
        INSERT INTO consultas (
          paciente_id, medico_id, fecha_hora, motivo_consulta, enfermedad_actual,
          pa_sistolica, pa_diastolica, fc, fr, sato2, temperatura, peso, talla, imc, glucosa,
          examen_general, cabeza_cuello, ojos_vision, boca_dentadura, cardiovascular, marcapasos_evidencia,
          pulmonar, abdomen, aneurisma_palpable, extremidades, neurologico,
          plan_terapeutico, indicaciones_no_farmacologicas, recomendaciones, proximo_control_fecha, proximo_control_motivo, estado
        ) VALUES (
          $1, 1, '2026-10-04 15:30:00',
          'Manejo integral geriátrico y control periódico.',
          'Familiar refiere que desde hace aproximadamente 20 días presenta molestias abdominales, distensión abdominal y episodios de diarrea alternados con constipación. Hace aproximadamente un año se realizó endoscopia y colonoscopia sin evidenciar alteraciones relevantes.',
          130, 70, 62, 18, 99.0, 36.5, 58.0, 1.52, 25.10, 60.7,
          'Paciente despierta y consciente, sin agitación psicomotriz. Orientada en persona, desorientada en espacio y tiempo.',
          'Cabeza normocéfala, cuello simétrico.',
          'Presencia de catarata senil bilateral. Antecedente de glaucoma bilateral y ceguera.',
          'Mucosas orales semihúmedas. Piezas dentales completas en regular estado.',
          'Ruidos cardiacos rítmicos y fonéticos, no se auscultan soplos. Se evidencia marcapasos.',
          TRUE,
          'Murmullo vesicular conservado. Crepitantes bibasales en ambos campos pulmonares.',
          'Abdomen blando y depresible, no doloroso a la palpación. Se palpa aneurisma abdominal importante.',
          TRUE,
          'Extremidades inferiores sin edema, pulsos periféricos presentes y simétricos.',
          'Funciones superiores con preservación parcial, memoria reciente disminuida.',
          'Ajuste farmacológico por molestias digestivas y optimización integral geriátrica.',
          'Dieta fraccionada baja en grasas y azúcares simples, rica en fibra soluble. Hidratación adecuada (1.5L agua al día repartida). Asistencia permanente para deambulación y prevención de caídas. Higiene postural.',
          'Signos de alarma: dolor abdominal intenso súbito, pulsación abdominal dolorosa, pérdida de fuerza o dificultad respiratoria.',
          '2026-11-05', 'Control clínico post-tratamiento digestivo y evolución de escalas', 'finalizada'
        ) RETURNING id
      `, [pId]);
      cId = nuevaC.rows[0].id;
    } else {
      cId = c.rows[0].id;
    }

    // Valoración geriátrica
    await pool.query(`DELETE FROM valoraciones_geriatricas WHERE paciente_id = $1`, [pId]);
    await pool.query(`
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
        '{"errores": 1}'::jsonb,
        10, 'Depresión establecida (10/15 puntos).',
        '{"puntos": 10}'::jsonb,
        5, 4, 'Presencia de síntomas de ansiedad (5 pts) y depresión (4 pts).',
        '{"ansiedad": 5, "depresion": 4}'::jsonb,
        22, 'Vive en casa propia con hijo y cuidadora fija (Maura Zorrilla). 7 hijos vivos con buen soporte familiar.'
      )
    `, [cId, pId]);

    // Prescripciones
    await pool.query(`DELETE FROM prescripciones WHERE paciente_id = $1`, [pId]);
    const meds = [
      { med: 'Lextor', conc: '10 mg', dosis: '1 comprimido', via: 'VO', frec: 'Cada 24 h AM', dur: 30, ind: 'Tomar en la mañana con desayuno' },
      { med: 'Endial Digest', conc: 'Comprimidos', dosis: '1 comprimido', via: 'VO', frec: 'Antes del desayuno y merienda', dur: 15, ind: 'Tomar 20 min antes de comer' },
      { med: 'Gastro Fast', conc: 'Suspensión', dosis: '1 cucharada', via: 'VO', frec: 'Antes de cada comida', dur: 10, ind: 'Protector gástrico previo a alimentos' },
      { med: 'Mucilam', conc: 'Polvo', dosis: '1 medida en 100 ml', via: 'VO', frec: 'Cada día AM', dur: 30, ind: 'Disolver en agua tibia en ayunas para motilidad' },
      { med: 'Flocas B12', conc: 'Ampolla inyectable', dosis: '1 ampolla', via: 'IM', frec: 'Cada 72 horas', dur: 9, ind: 'Aplicación intramuscular por personal de enfermería' },
      { med: 'Bromuro de Ipratropio', conc: '20 mcg/puff', dosis: '1 puff', via: 'Inhalatoria', frec: 'Cada 8 horas', dur: 30, ind: 'Inhalación con aerocámara' },
      { med: 'Restural', conc: 'Cápsulas', dosis: '1 cápsula', via: 'VO', frec: 'Almuerzo', dur: 30, ind: 'Suplemento nutricional con comida' },
      { med: 'Rifaximina', conc: '550 mg', dosis: '1 comprimido', via: 'VO', frec: 'Cada 12 horas', dur: 7, ind: 'Antibiótico no absorbible para sobrecrecimiento bacteriano' }
    ];

    for (const m of meds) {
      await pool.query(`
        INSERT INTO prescripciones (consulta_id, paciente_id, medicamento, principio_activo, concentracion, dosis, via, frecuencia, duracion_dias, indicaciones_toma)
        VALUES ($1, $2, $3, $3, $4, $5, $6, $7, $8, $9)
      `, [cId, pId, m.med, m.conc, m.dosis, m.via, m.frec, m.dur, m.ind]);
    }

    // Conciliaciones
    await pool.query(`DELETE FROM conciliacion_farmacologica WHERE paciente_id = $1`, [pId]);
    const concs = [
      { med: 'Valcote 500 mg', accion: 'Mantener', ant: 'Valcote 500 mg VO cada 24h PM', nueva: 'Valcote 500 mg VO cada 24h PM', mot: 'Buen control neurológico crónico, se mantiene esquema.' },
      { med: 'Vasoactin', accion: 'Mantener', ant: 'Vasoactin VO cada 24h', nueva: 'Vasoactin VO cada 24h', mot: 'Continuar profilaxis cerebrovascular.' },
      { med: 'Clopidogrel 75 mg', accion: 'Suspender', ant: 'Clopidogrel 75 mg VO diario con almuerzo', nueva: 'Suspendido temporalmente', mot: 'Indicación médica por sospecha de microhemorragia digestiva oculta y aneurisma aórtico en seguimiento.' },
      { med: 'Iltux HCT 40/12.5 mg', accion: 'Mantener', ant: 'Iltux HCT 40/12.5 mg VO cada 24h', nueva: 'Iltux HCT 40/12.5 mg VO cada 24h', mot: 'Cifras tensionales en rango meta (130/70 mmHg).' },
      { med: 'Nabila 5 mg', accion: 'Mantener', ant: 'Nabila 5 mg VO cada 24h PM', nueva: 'Nabila 5 mg VO cada 24h PM', mot: 'FC 62 lpm adecuada.' },
      { med: 'Lextor 10 mg', accion: 'Agregar', ant: 'No tomaba', nueva: '1 comprimido VO cada 24h AM', mot: 'Manejo del componente ansioso-depresivo (Yesavage 10/15).' },
      { med: 'Rifaximina 550 mg', accion: 'Agregar', ant: 'No tomaba', nueva: '1 comprimido VO cada 12h por 7 días', mot: 'Sobrecrecimiento bacteriano y distensión abdominal alternante.' },
    ];

    for (const c of concs) {
      await pool.query(`
        INSERT INTO conciliacion_farmacologica (consulta_id, paciente_id, medicamento_nombre, estado_accion, medicacion_anterior, nueva_indicacion, motivo_justificacion)
        VALUES ($1, $2, $3, $4, $5, $6, $7)
      `, [cId, pId, c.med, c.accion, c.ant, c.nueva, c.mot]);
    }

    console.log('✅ Expediente de Doña Agustina sembrado con éxito al 100%.');
  } catch (e) {
    console.error('Error:', e);
  } finally {
    await pool.end();
  }
}

main();
