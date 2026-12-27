/** Spotlights: their kinds, sizes, frames and light. */
export default {
  // In the library
  Spotlight: 'سبوت',
  'Frameless spotlight': 'سبوت بدون إطار',
  'Double spotlight': 'سبوت مزدوج',
  'Triple spotlight': 'سبوت ثلاثي',
  'Linear spotlight': 'سبوت خطي',
  'Surface-mounted spotlight': 'سبوت على السطح',

  // Kinds
  'Kind and frame': 'النوع والإطار',
  Regular: 'عادي',
  'The plain downlight: its lamp just inside its frame, shining straight down.': 'السبوت المعتاد: لمبته داخل الإطار مباشرة، وضوؤه لأسفل.',
  'Deep, no glare': 'غاطس بدون وهج',
  'Its lamp is set well back in the ceiling: it lights the room, and you hardly see where from.': 'لمبته غاطسة داخل السقف: يضيء الغرفة ولا تكاد ترى مصدر الضوء.',
  Adjustable: 'متحرك',
  'Its lamp tilts, to light a picture, a niche or the front of a cabinet.': 'لمبته تميل لتضيء لوحة أو نيش أو واجهة دولاب.',
  'Wall washer': 'إضاءة حائط',
  'Spreads its light over the wall it faces. Put it 60 to 90 cm from the wall.': 'يفرش ضوءه على الحائط المقابل له. ضعه على بُعد 60 إلى 90 سم من الحائط.',
  Pinhole: 'فتحة دقيقة',
  'Its light comes out of a small opening: hardly anything to see on the ceiling.': 'يخرج ضوؤه من فتحة صغيرة: لا يكاد يظهر شيء على السقف.',
  'Flat LED panel': 'بانل LED مسطح',
  'A flat, frosted face that glows all over: a wide, soft light.': 'وجه مسطح مصنفر يضيء كله: ضوء واسع وناعم.',
  Linear: 'خطي',
  'A row of tiny lamps in one narrow slot.': 'صف من لمبات صغيرة في شق واحد ضيق.',
  'A can under the ceiling, with nothing set into it: for a ceiling with no gypsum.': 'علبة أسفل السقف لا يدخل منها شيء فيه: للسقف بدون جبس.',
  'There’s no gypsum ceiling here, and this one has to be set into one. Give the room a gypsum ceiling, or choose a surface-mounted one.':
    'لا يوجد سقف جبس هنا، وهذا النوع يُركّب داخله. أضف سقف جبس للغرفة، أو اختر النوع «على السطح».',

  // Its size
  '{size} hole': 'فتحة {size}',
  'Hole in the ceiling': 'فتحة السقف',
  'Slot’s width': 'عرض الشق',
  'Can’s width': 'عرض العلبة',
  'Usual sizes': 'المقاسات المعتادة',
  'With no frame, only the hole shows on the ceiling.': 'بدون إطار لا يظهر على السقف إلا الفتحة.',
  'With its frame it’s {size} across on the ceiling.': 'عرضه على السقف بالإطار {size}.',
  'With its frame it’s {a} × {b} on the ceiling.': 'مقاسه على السقف بالإطار {a} في {b}.',

  // Its lamps, shape and frame
  Lamps: 'اللمبات',
  '{n} lamps': '{n} لمبات',
  Single: 'مفرد',
  Double: 'مزدوج',
  Triple: 'ثلاثي',
  Four: 'رباعي',
  'Round in a square': 'دائري داخل مربع',
  'Slim frame': 'إطار رفيع',
  Frameless: 'بدون إطار',
  'Plastered into the gypsum: no edge, no frame, painted over with the ceiling.': 'يُثبّت ويُمعجن مع الجبس: بدون حافة أو إطار، ويُدهن مع السقف.',
  'Make the others in {room} the same ({n})': 'اجعل بقية سبوتات {room} مثله ({n})',
  'Make every spotlight on this floor the same ({n})': 'اجعل كل سبوتات هذا الدور مثله ({n})',
  Inside: 'من الداخل',
  '{color} inside': '{color} من الداخل',

  // Its light
  'Beam angle': 'زاوية الضوء',
  'Narrow: a pool of light on one thing': 'ضيقة: بقعة ضوء على شيء واحد',
  'Medium: a table, a counter': 'متوسطة: لطاولة أو كاونتر',
  'Wide: a room’s own light': 'واسعة: لإضاءة الغرفة',
  'Very wide: soft, over everything': 'واسعة جدًا: ضوء ناعم على كل شيء',
  Tilted: 'الميل',
  'Aim it at the nearest wall': 'وجّهه إلى أقرب حائط',
  'Aimed at the nearest wall': 'موجّه إلى أقرب حائط',
  'The arrow on the plan is the way it’s aimed: turn it to aim it elsewhere.': 'السهم على المخطط هو اتجاه الضوء: أدِر السبوت لتوجيهه إلى مكان آخر.',
} as Record<string, string>
