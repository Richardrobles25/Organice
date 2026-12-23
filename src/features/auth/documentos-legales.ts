// Términos y condiciones y Aviso de privacidad (Figma: "Términos y condiciones" y "Aviso de privacidad").
// Texto PRELIMINAR del diseño: lo debe revisar y sustituir un abogado antes de publicar (Fase 4).
// Al cambiar el texto, sube la versión: el registro guarda qué versión aceptó cada persona.

export type DocumentoLegal = {
  titulo: string
  version: string
  actualizado: string
  secciones: { id: string; titulo: string; texto: string }[]
}

export const TERMINOS: DocumentoLegal = {
  titulo: 'Términos y condiciones',
  version: '1.0',
  actualizado: '04/11/2026',
  secciones: [
    {
      id: 'aceptacion',
      titulo: '1. Aceptación',
      texto:
        'Al crear una cuenta o usar ORGANICE aceptas estos términos. Si no estás de acuerdo, no uses la plataforma.',
    },
    {
      id: 'tu-cuenta',
      titulo: '2. Tu cuenta',
      texto:
        'Eres responsable de la información que registras y de mantener segura tu contraseña. Debes verificar tu correo para apartar fechas.',
    },
    {
      id: 'reservas',
      titulo: '3. Reservas, anticipos y pagos',
      texto:
        'Apartas una fecha con el anticipo que pide el proveedor; si el evento está próximo, pagas el total. Los pagos pasan por la plataforma con tarjeta, OXXO o SPEI. ORGANICE no retiene el dinero de los proveedores.',
    },
    {
      id: 'cancelaciones',
      titulo: '4. Cancelaciones y reembolsos',
      texto:
        'Si cancelas en los 7 días siguientes a pagar, y antes de que empiece el evento, te devolvemos todo lo que pagaste. Después de ese plazo, la devolución depende de la política de cancelación del proveedor. Si cancela el proveedor, siempre te devolvemos todo. El dinero llega en 5 a 10 días hábiles.',
    },
    {
      id: 'resenas',
      titulo: '5. Reseñas',
      texto:
        'Solo pueden opinar quienes apartaron un servicio por ORGANICE y ya tuvieron su evento. Los proveedores también califican a sus clientes: esa calificación no es pública y solo la ven los proveedores a los que ya les pagaste un anticipo. Las reseñas ofensivas o falsas pueden reportarse y revisarse.',
    },
    {
      id: 'responsabilidades',
      titulo: '6. Responsabilidades',
      texto:
        'Cada proveedor es responsable del servicio que presta. ORGANICE facilita la reserva y el pago, pero no presta los servicios del evento.',
    },
  ],
}

export const PRIVACIDAD: DocumentoLegal = {
  titulo: 'Aviso de privacidad',
  version: '1.1',
  actualizado: '16/12/2026',
  secciones: [
    {
      id: 'responsable',
      titulo: '1. Quién es el responsable',
      texto:
        'ORGANICE es el responsable del tratamiento de tus datos personales. Puedes escribirnos al correo de privacidad (por definir) para cualquier duda sobre este aviso.',
    },
    {
      id: 'datos',
      titulo: '2. Qué datos recabamos',
      texto:
        'Datos de tu cuenta (nombre, correo y teléfono), datos de tus eventos y reservas, y datos técnicos del dispositivo. No guardamos datos de tarjetas: los pagos los procesa la pasarela de pagos. Si registras un negocio, también tus documentos de identidad y fiscales y un video corto de tu cara, que es un dato personal sensible y se graba solo con tu permiso.',
    },
    {
      id: 'usos',
      titulo: '3. Para qué usamos tus datos',
      texto:
        'Para crear tu cuenta, mostrarte lo disponible en tu fecha, procesar tus reservas y pagos, enviarte avisos y comprobantes, y mejorar el servicio. El video de tu cara se usa solo para compararlo con tu identificación: lo ve el equipo que revisa tu solicitud y se borra al aprobarla, al cancelarla o si pasa 30 días detenida. La constancia fiscal se consulta en la página del SAT.',
    },
    {
      id: 'compartimos',
      titulo: '4. Con quién los compartimos',
      texto:
        'Con el proveedor que reservas, solo después de apartar, y con empresas que nos ayudan a operar, como la pasarela de pagos y el envío de correos.',
    },
    {
      id: 'derechos',
      titulo: '5. Tus derechos',
      texto:
        'Puedes acceder, rectificar, cancelar u oponerte al uso de tus datos, y descargar una copia, desde el Centro de privacidad de tu cuenta.',
    },
  ],
}
