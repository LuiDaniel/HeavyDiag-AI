/* ─────────────────────────────────────────────────────────────
   DATOS DE DEMOSTRACIÓN — FICTICIOS
   Nada de este archivo es información técnica real de Caterpillar.
   Documentos, páginas, códigos, PIN y mediciones son sintéticos y
   solo sirven para mostrar cómo se verá la interfaz.
   La forma de los objetos sigue el esquema de docs/BASE_DE_DATOS.md.
   ───────────────────────────────────────────────────────────── */
window.DB = {
  manufacturers: [{ id:'cat', name:'Caterpillar' }],

  models: [
    { id:'cat-329e', mfr:'cat', name:'329E', type:'Excavadora hidráulica', pilot:true, tint:'#F2BD2B', shade:'#C9951A',
      variants:[
        { name:'329E', serial:'Rango de serie pendiente de verificar', source:null },
        { name:'329E L', serial:'Rango de serie pendiente de verificar', source:null }
      ],
      systems:['Motor','Sistema hidráulico','Sistema eléctrico','Monitor y cabina','Tren de rodaje','Refrigeración'] },
    { id:'cat-320cl', mfr:'cat', name:'320C L', type:'Excavadora hidráulica', pilot:true, tint:'#E8B024', shade:'#B98A14',
      variants:[ { name:'320C L', serial:'Rango de serie pendiente de verificar', source:null } ],
      systems:['Motor','Sistema hidráulico','Sistema eléctrico','Monitor y cabina','Tren de rodaje'] }
  ],

  machines: [
    { id:'m1', model:'cat-329e', alias:'Excavadora 07', pin:'DEMO-329E-0007', site:'Obra Norte', hours:11240 },
    { id:'m2', model:'cat-320cl', alias:'Excavadora 03', pin:'DEMO-320C-0003', site:'Taller central', hours:18615 }
  ],

  /* status: validado | provisional | revision | desconocido */
  documents: [
    { id:'d1', title:'Manual de operación y mantenimiento', kind:'Operación y mantenimiento', models:['cat-329e'], rev:'R2', lang:'ES', pages:212, status:'validado', ext:'PDF', size:'18,4 MB', hash:'9f2c41aa…be07', imported:'05 dic 2026' },
    { id:'d2', title:'Esquema eléctrico — sistema de monitor', kind:'Esquema eléctrico', models:['cat-329e'], rev:'R1', lang:'ES', pages:4, status:'provisional', ext:'PDF', size:'6,1 MB', hash:'31d0e9c2…4a11', imported:'05 dic 2026' },
    { id:'d3', title:'Manual de servicio — sistema hidráulico', kind:'Servicio', models:['cat-320cl'], rev:'R3', lang:'EN', pages:388, status:'provisional', ext:'PDF', size:'42,7 MB', hash:'c7a8e3f0…91d2', imported:'06 dic 2026' },
    { id:'d4', title:'Boletín técnico — sensor de temperatura', kind:'Boletín técnico', models:['cat-329e','cat-320cl'], rev:'R1', lang:'ES', pages:6, status:'revision', ext:'PDF', size:'1,2 MB', hash:'5be19d7c…0c3e', imported:'06 dic 2026' },
    { id:'d5', title:'escaneado_0042', kind:'Sin clasificar', models:[], rev:'—', lang:'?', pages:14, status:'desconocido', ext:'TIFF', size:'9,8 MB', hash:'02aa6b93…7fe5', imported:'07 dic 2026' },
    { id:'d6', title:'Guía de códigos de diagnóstico', kind:'Códigos de diagnóstico', models:['cat-329e'], rev:'R1', lang:'ES', pages:64, status:'validado', ext:'PDF', size:'3,3 MB', hash:'e4f7a210…5c98', imported:'07 dic 2026' }
  ],

  /* Texto por página (sintético) para el buscador de contenido */
  pages: [
    { doc:'d1', page:84, label:'84', text:'Antes de revisar el sistema eléctrico de la cabina, estacione la máquina en terreno nivelado, baje el equipo de trabajo al suelo y gire el interruptor general a desconectado. Texto sintético de prueba.' },
    { doc:'d1', page:131, label:'131', text:'El monitor muestra las alertas del sistema de refrigeración. Si la indicación de temperatura no coincide con la condición real, consulte el procedimiento de prueba del sensor. Texto sintético de prueba.' },
    { doc:'d2', page:2, label:'E-2', text:'Circuito de alimentación del monitor: batería, interruptor general, fusible de cabina, relé de arranque y conector del monitor. Verifique continuidad de masa. Texto sintético de prueba.' },
    { doc:'d2', page:3, label:'E-3', text:'Conector del monitor: identificación de terminales según la tabla de la página. Los valores de tensión deben tomarse del manual aplicable a la serie. Texto sintético de prueba.' },
    { doc:'d3', page:57, label:'57', text:'Hydraulic pump pressure test. Connect the gauge to the test port and record the readings for each circuit. Synthetic test text.' },
    { doc:'d4', page:1, label:'1', text:'Lecturas de temperatura incorrectas pueden deberse a un sensor dañado, a un conector con corrosión o a un cableado abierto. Aplicabilidad por serie pendiente de revisión. Texto sintético de prueba.' },
    { doc:'d6', page:12, label:'12', text:'DEMO-0110-03 Señal del sensor de temperatura del refrigerante por encima del rango normal. DEMO-0110-04 Señal por debajo del rango normal. Texto sintético de prueba.' },
    { doc:'d6', page:19, label:'19', text:'DEMO-0263-03 Tensión de alimentación del sensor fuera de rango. DEMO-0041-04 Alimentación del monitor por debajo de lo esperado. Texto sintético de prueba.' }
  ],

  /* Códigos de ejemplo (prefijo DEMO: no son códigos reales) */
  codes: [
    { code:'DEMO-0110-03', module:'Motor', desc:'Señal del sensor de temperatura del refrigerante por encima del rango normal', models:['cat-329e'], doc:'d6', page:12, proto:'Ejemplo' },
    { code:'DEMO-0110-04', module:'Motor', desc:'Señal del sensor de temperatura del refrigerante por debajo del rango normal', models:['cat-329e'], doc:'d6', page:12, proto:'Ejemplo' },
    { code:'DEMO-0263-03', module:'Motor', desc:'Tensión de alimentación del sensor fuera de rango', models:['cat-329e'], doc:'d6', page:19, proto:'Ejemplo' },
    { code:'DEMO-0041-04', module:'Monitor', desc:'Alimentación del monitor por debajo de lo esperado', models:['cat-329e'], doc:'d6', page:19, proto:'Ejemplo' }
  ],

  /* estado: abierto | no-resuelto | verificado */
  sessions: [
    { id:'s1', title:'Monitor apagado al arrancar', machine:'m1', mode:'Síntoma', status:'abierto', updated:'Hoy, 10:42', progress:[1,1,2,0,0], tech:'Técnico 1',
      hyps:[
        { t:'Falta de alimentación al monitor', w:46, st:'En prueba' },
        { t:'Fusible del circuito de cabina abierto', w:28, st:'Descartando' },
        { t:'Conector del monitor suelto o dañado', w:18, st:'Pendiente' },
        { t:'Falla interna del monitor', w:8, st:'Pendiente' } ],
      evidence:[
        { doc:'d2', page:2, q:'Circuito de alimentación del monitor: batería, interruptor general, fusible de cabina, relé…' },
        { doc:'d1', page:84, q:'Estacione la máquina en terreno nivelado, baje el equipo de trabajo al suelo…' },
        { doc:'d4', page:1, q:'Un conector con corrosión o un cableado abierto…', warn:'Aplicabilidad por serie pendiente' } ] },
    { id:'s2', title:'Lectura de temperatura incorrecta', machine:'m2', mode:'Combinado', status:'no-resuelto', updated:'Ayer, 17:20', progress:[1,1,1,0,0], tech:'Técnico 1',
      hyps:[ { t:'Sensor de temperatura dañado', w:40, st:'Pendiente' }, { t:'Corrosión en el conector', w:35, st:'Pendiente' }, { t:'Cableado abierto', w:25, st:'Pendiente' } ],
      evidence:[ { doc:'d4', page:1, q:'Lecturas de temperatura incorrectas pueden deberse a un sensor dañado…', warn:'Aplicabilidad por serie pendiente' } ] },
    { id:'s3', title:'Alarma de presión hidráulica intermitente', machine:'m1', mode:'Código', status:'verificado', updated:'03 dic 2026', progress:[1,1,1,1,1], tech:'Técnico 2',
      hyps:[ { t:'Conector del interruptor de presión flojo', w:100, st:'Confirmado por el técnico' } ],
      evidence:[ { doc:'d1', page:131, q:'El monitor muestra las alertas del sistema…' } ] },
    { id:'s4', title:'Arranque lento en frío', machine:'m2', mode:'Síntoma', status:'abierto', updated:'01 dic 2026', progress:[1,2,0,0,0], tech:'Técnico 2',
      hyps:[ { t:'Batería con carga insuficiente', w:55, st:'Pendiente' }, { t:'Precalentamiento inactivo', w:45, st:'Pendiente' } ],
      evidence:[] }
  ],

  activity: [
    { icon:'upload', tone:'acc', t:'Guía de códigos de diagnóstico importada', s:'64 páginas · texto extraído · validada', at:'Hoy, 09:15' },
    { icon:'tag', tone:'warn', t:'escaneado_0042 necesita clasificación', s:'Imagen escaneada · OCR pendiente', at:'Hoy, 09:02' },
    { icon:'pulse', tone:'info', t:'Sesión “Monitor apagado al arrancar” actualizada', s:'Excavadora 07 · paso 3 de 5', at:'Hoy, 10:42' },
    { icon:'checkc', tone:'ok', t:'Caso verificado por el técnico', s:'Alarma de presión hidráulica intermitente', at:'03 dic' }
  ]
};
