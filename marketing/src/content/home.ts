/**
 * Every text of the home page. Wording agreed with Manu on 2027-01-01; the
 * feature texts are those of the printed brochure. Components hold no copy.
 */

export const META = {
  title: "Control de acceso para comunidades de vecinos",
  description:
    "Gestione quién entra en la piscina y en las zonas comunes de su comunidad, cuándo y con qué permisos. Con todo registrado.",
} as const;

export const CTA = {
  demo: "Solicitar una demo",
  contact: "Contactar",
} as const;

export const NAV = {
  label: "Principal",
  skip: "Ir al contenido",
  home: "Inicio",
  pool: "Piscina",
  steps: "Cómo funciona",
  features: "Funciones",
  faq: "Preguntas",
} as const;

export const HERO = {
  kicker: "Control de acceso para comunidades de vecinos",
  title: "Tenga el control de las zonas comunes de su comunidad",
  lead: "Gestione quién entra, cuándo y con qué permisos. Un escaneo y la decisión está tomada, con todo registrado.",
  sceneDescription:
    "Ilustración animada de una piscina comunitaria vista desde arriba. Una vecina enseña su pase, la pantalla indica acceso correcto y entra a bañarse. Después lo intenta un invitado sin pases y la pantalla muestra que no quedan.",
  pause: "Pausar la animación",
  play: "Reanudar la animación",
} as const;

/** Labels of the screen shown in the hero. They mirror the product's own. */
export const SCAN_PANEL = {
  waiting: "Esperando un pase",
  waitingHint: "QR, código de barras o NFC",
  reading: "Leyendo el pase",
  granted: "Acceso correcto",
  denied: "No quedan pases",
  inside: "personas dentro",
} as const;

export const POOL = {
  title: "La piscina, en orden todo el verano",
  items: [
    {
      title: "Carnets al día",
      text: "Cada vecino tiene su carnet con foto, vivienda y fechas de validez.",
    },
    {
      title: "Invitados sin discusiones",
      text: "El bono de invitaciones se descuenta al escanear y el saldo está a la vista.",
    },
    {
      title: "Quién está dentro",
      text: "Lista de las personas que están en el recinto, con su hora de entrada.",
    },
    {
      title: "Cierre en un clic",
      text: "Al terminar el día se vacía el recinto.",
    },
  ],
  closing:
    "Y cuando quiera controlar otra zona, como la pista o el gimnasio, el sistema es el mismo.",
  /** People on the plan, each with the time they came in. */
  illustration: {
    description:
      "Plano de la piscina con las personas que están dentro. Junto a cada una aparecen su nombre y la hora a la que entró.",
    people: {
      swimmer: { name: "Lucía Romero", since: "Desde las 11:05" },
      guest: { name: "Invitado de Tomás", since: "Desde las 11:40" },
      sunbather: { name: "Nuria Campos", since: "Desde las 10:32" },
    },
  },
} as const;

export const STEPS = {
  title: "Cómo funciona",
  items: [
    {
      title: "Cree el pase",
      text: "Diseñe pases a su medida con los datos que necesite: foto, vivienda, vigencia, invitaciones...",
    },
    {
      title: "Escanee",
      text: "QR, código de barras o NFC. Con la cámara del móvil o un lector USB/Bluetooth.",
    },
    {
      title: "Decisión al instante",
      text: "El sistema valida el pase, aplica sus reglas y deja constancia del acceso.",
    },
  ],
  passIllustration: {
    description:
      "Los datos que elige, como la foto, la vivienda, la vigencia y las invitaciones, ocupan su lugar en el pase.",
    fields: ["Foto", "Vivienda", "Vigencia", "Invitaciones"],
    pass: {
      type: "Residente",
      home: "Portal 3, 2.º B",
      validity: "Hasta el 30/09",
      guests: "10 invitaciones",
    },
  },
  codes: { barcode: "Código de barras", qr: "QR", nfc: "NFC" },
  decisionIllustration: {
    description:
      "El sistema comprueba que el pase está activo, en fechas y con invitaciones disponibles. Si todo es correcto, registra la entrada con su hora.",
    checks: ["Pase activo", "Dentro de las fechas", "Quedan invitaciones"],
    result: "Entrada registrada",
    time: "18:42",
  },
} as const;

export const FEATURES = {
  daily: {
    title: "Pensado para el día a día",
    items: [
      {
        title: "Fácil de usar",
        text: "Cualquier persona del equipo lo maneja en minutos, sin formación técnica.",
      },
      {
        title: "Sin hardware dedicado",
        text: "Funciona con el móvil, la tablet o el ordenador que ya tiene.",
      },
      {
        title: "QR, código de barras y NFC",
        text: "Escaneo con cámara o con lectores externos USB y Bluetooth.",
      },
      {
        title: "Pases con su imagen",
        text: "Diseñe la apariencia de los pases: logotipo, colores, foto y campos visibles.",
      },
      {
        title: "Datos a su medida",
        text: "Cada cliente define sus propios campos, tipos de pase y reglas de funcionamiento.",
      },
      {
        title: "Vigencias y bonos",
        text: "Pases temporales, bonos de invitaciones, aforos... el sistema comprueba la validez en cada escaneo.",
      },
    ],
    illustration: {
      description:
        "Tres pases con diseños distintos: uno de residente con foto y vivienda, un bono del que quedan siete de diez invitaciones y uno temporal con fechas.",
      resident: { type: "Residente", name: "Lucía Romero", home: "Portal 3, 2.º B" },
      guests: { type: "Bono de invitados", total: 10, left: 7, text: "Quedan 7 de 10" },
      temporary: { type: "Temporal", dates: "Del 1 al 15 de agosto" },
    },
  },
  control: {
    title: "Control y trazabilidad",
    items: [
      {
        title: "Habilite o deshabilite accesos",
        text: "Desactive un pase cuando lo necesite y vuelva a activarlo después. Si alguien lo escanea, el sistema avisa.",
      },
      {
        title: "Control de presencia",
        text: "Consulte quién se encuentra dentro del recinto en cualquier momento, con entradas y salidas correlacionadas.",
      },
      {
        title: "Registro y auditoría completos",
        text: "Historial detallado de todos los accesos: quién, cuándo, con qué pase y con qué resultado. Filtre, consulte y justifique cualquier incidencia ante la comunidad o la dirección.",
      },
      {
        title: "Varios puntos de acceso a la vez",
        text: "Portería, piscina, garaje y pista deportiva pueden operar simultáneamente desde distintos dispositivos, sobre los mismos datos.",
      },
      {
        title: "Sus datos, protegidos",
        text: "Copias de seguridad automáticas de toda la información. Ante cualquier imprevisto, sus datos siguen a salvo.",
      },
    ],
    illustration: {
      description:
        "Portería, piscina, garaje y pista envían sus accesos a un mismo registro, con la hora, la persona y el resultado. El último es un pase desactivado, del que el sistema avisa.",
      entries: [
        { place: "Piscina", time: "18:42", who: "Lucía Romero", outcome: "Entrada", granted: true },
        { place: "Garaje", time: "18:40", who: "Tomás Gil", outcome: "Salida", granted: true },
        { place: "Pista", time: "18:37", who: "Nuria Campos", outcome: "Entrada", granted: true },
        { place: "Portería", time: "18:31", who: "Marcos Vidal", outcome: "Pase desactivado", granted: false },
      ],
    },
  },
} as const;

export const SUPPORT = {
  title: "Le acompañamos desde el primer día",
  text: "Configuración según sus normas, carga inicial de vecinos, formación de quien esté en la puerta y soporte durante el servicio.",
} as const;

export const SECURITY = {
  title: "Seguridad y protección de datos",
  items: [
    "Los datos de cada comunidad están separados de los de las demás.",
    "Cada persona del equipo ve solo lo que le corresponde, con tres niveles de permiso.",
    "Sus datos siempre disponibles.",
    "Se hacen copias de seguridad diarias de los datos.",
  ],
} as const;

export const FAQ = {
  title: "Preguntas frecuentes",
  items: [
    {
      question: "¿Hay que instalar algo?",
      answer: "No. Funciona en el navegador.",
    },
    {
      question: "¿Abre la puerta o un torno?",
      answer: "No. Ayuda a la persona que controla la entrada.",
    },
    {
      question: "¿Qué lector necesito?",
      answer: "Uno de códigos de barras, QR o NFC.",
    },
    {
      question: "¿Hace falta internet?",
      answer:
        "Puede funcionar con internet y, en instalaciones dedicadas, de forma offline.",
    },
    {
      question: "¿Qué pasa al acabar la temporada?",
      answer:
        "Los carnets se pueden desactivar y volver a activar al año siguiente.",
    },
    {
      question: "¿Cuánto cuesta?",
      answer:
        "Depende del tamaño de la comunidad. Le damos un presupuesto en la demostración.",
    },
  ],
} as const;

export const FORM = {
  switchLabel: "Qué necesita",
  demo: {
    title: "Solicite una demo",
    text: "Le enseñamos el sistema con el caso de su comunidad y le damos un presupuesto.",
    messageLabel: "¿Qué le gustaría ver?",
    success:
      "Hemos recibido su solicitud. Le escribiremos al correo que nos ha indicado para acordar la demo.",
  },
  contact: {
    title: "Escríbanos",
    text: "Si todavía no necesita una demo, pregúntenos lo que quiera saber.",
    messageLabel: "Mensaje",
    success:
      "Hemos recibido su mensaje. Le responderemos al correo que nos ha indicado.",
  },
  fields: {
    name: "Nombre",
    email: "Correo electrónico",
    community: "Comunidad o despacho",
    phone: "Teléfono",
    homes: "Número de viviendas",
    optional: "opcional",
    /** Label of the trap field, hidden from people. */
    trap: "No rellene este campo",
  },
  submitting: "Enviando...",
  again: "Enviar otro mensaje",
  privacyBefore:
    "Usaremos estos datos solo para responderle. Puede pedir que los corrijamos o los borremos. Más información en la",
  privacyLink: "política de privacidad",
  errors: {
    name: "Escriba su nombre.",
    email: "Escriba un correo válido, como nombre@ejemplo.es.",
    community: "Escriba el nombre de la comunidad o del despacho.",
    message: "Escriba un mensaje de hasta 2.000 caracteres.",
    phone: "Escriba un teléfono válido o deje el campo vacío.",
    homes: "Escriba un número entre 1 y 10.000 o deje el campo vacío.",
    invalid: "Revise los campos marcados.",
    rateLimited:
      "Ha enviado varias solicitudes seguidas. Espere unos minutos y vuelva a intentarlo.",
    delivery:
      "No se ha podido enviar. Sus datos siguen en el formulario; vuelva a intentarlo en unos minutos.",
  },
} as const;

export const FOOTER = {
  clientLogin: "Acceso para clientes",
  legalNotice: "Aviso legal",
  privacy: "Privacidad",
  cookies: "Cookies",
  label: "Pie de página",
} as const;

export const NOT_FOUND = {
  title: "Esta página no existe",
  text: "Puede que la dirección haya cambiado.",
  link: "Volver al inicio",
} as const;
