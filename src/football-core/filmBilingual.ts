// Bilingual (EN/ES) coaching strings and stable versioned script/role identifiers
// for all seven Coach Core AI teaching examples (154 roles total).
// All Spanish football terminology remains marked for qualified bilingual coach review.
import type { FilmKind } from './filmInstall';
import type { FilmJob } from './filmJobs';
import type { UnitRole } from './filmUnits';

export const FILM_SCRIPT_VERSION = 'film-script@2' as const;

export const BILINGUAL_REVIEW_MARKER = {
  en: 'Draft — Coach Verify',
  es: 'Borrador · Revisar con un entrenador bilingüe',
} as const;

export type FilmLanguage = 'en' | 'es';
export type FilmRoleRow = Pick<
  FilmJob | UnitRole,
  'id' | 'side' | 'label' | 'job' | 'key' | 'first' | 'trigger' | 'next' | 'finish' | 'replacement'
>;

export type LocalizedFilmJob = FilmRoleRow & {
  qualifiedId: string;
  scriptId: string;
  scriptVersion: typeof FILM_SCRIPT_VERSION;
  lang: FilmLanguage;
  reviewMarker: string;
  bilingualReviewRequired: boolean;
};

export function qualifiedRoleId(side: 'offense' | 'defense', id: string): string {
  return `${side}/${id}`;
}

export function scriptIdFor(kind: FilmKind): string {
  return `${kind}@2`;
}

// Exact phrase dictionary covering all static cues across the seven families.
const EXACT_ES: Record<string, string> = {
  // General & review states
  'Coach Choice Needed': 'Decisión del entrenador pendiente',
  'Alignment only': 'Solo alineación',
  'Competition format': 'Formato de competencia',
  'Current drawing': 'Diagrama actual',
  'Hold your spot.': 'Mantén tu posición.',
  'Wait for a permitted format.': 'Espera un formato permitido.',
  'Confirm the format with the coach.': 'Confirma el formato con el entrenador.',
  'No live rep.': 'Sin repetición en vivo.',
  'Confirm your assignment with the coach.': 'Confirma tu asignación con el entrenador.',
  'When the assignment is set': 'Cuando se defina la asignación',
  'Rehearse the call before teaching it.': 'Ensaya la jugada antes de enseñarla.',
  'Stop at the teaching landmark and review the assignment.': 'Detente en la marca de enseñanza y revisa la asignación.',
  'Stay with the play through the whistle.': 'Acompaña la jugada hasta el silbatazo.',
  'Secure the ball until the whistle.': 'Protege el balón hasta el silbatazo.',
  'Sustain protection until the whistle.': 'Mantén la protección hasta el silbatazo.',
  'Keep your spacing and stay available until the whistle.': 'Mantén tu separación y sigue disponible para recibir hasta el silbatazo.',
  'Stay in your rush lane until the whistle.': 'Mantente en tu carril de presión hasta el silbatazo.',
  'Maintain leverage in coverage until the whistle.': 'Mantén tu posición de ventaja en cobertura hasta el silbatazo.',
  'Set your feet and read the coverage.': 'Afirma los pies y lee la cobertura.',
  'Pursue to the whistle.': 'Persigue hasta el silbatazo.',
  'Stop the runner at contact.': 'Detén al corredor al contacto.',
  'Arrive in support of the first defender.': 'Llega en apoyo del primer defensor.',
  'Close on the throw until the ball falls incomplete.': 'Cierra hacia el pase hasta que caiga incompleto.',
  'The pass falls incomplete.': 'El pase cae incompleto.',
  'The run ends at the sideline.': 'La carrera termina en la banda.',
  'Carry the ball across the goal line.': 'Lleva el balón hasta la zona de anotación.',
  'Watch the back finish the run.': 'Observa al corredor terminar la carrera.',
  'Follow the throw through the finish.': 'Sigue el pase hasta el final.',

  // Slant Flat & Pass offense
  'Stay on the assigned down lineman.': 'Quédate sobre el liniero defensivo asignado.',
  'Take the first threat through the gap. Pass off movement.': 'Toma la primera amenaza por el hueco; entrega los cruces.',
  'Close the cushion, square up and mirror the corner. Keep inside leverage for the run.':
    'Recorta el espacio, encuádrate y refleja al esquinero; mantén palanca interior para la carrera.',
  'Cut off pursuit': 'Cortar la persecución',
  'Work upfield and inside. Track the safety coming across from the back side.':
    'Avanza campo arriba y hacia adentro; sigue al profundo que cruza desde el lado débil.',
  'Take the inside angle to the outside linebacker. Settle between him and the runner.':
    'Toma el ángulo interior hacia el apoyador exterior y colócate entre él y el corredor.',
  'The punt clears the line.': 'El despeje supera la línea.',
  'Protect the ball': 'Proteger el balón',
  'Catch and set': 'Recibir y plantar',
  'Three-step drop': 'Retroceso de tres pasos',
  'Three steps, no hitch': 'Tres pasos, sin paso extra',
  'Three steps and sit': 'Tres pasos y esperar',
  'Throwing window': 'Ventana de pase',
  'At the set point': 'Al plantar los pies',
  'Hold the ball and confirm the progression.': 'Retén el balón y confirma la progresión.',
  'Route landmark': 'Marca de la ruta',
  'At the break': 'Al corte de la ruta',
  'Track the pass through the catch point.': 'Sigue el balón hasta el punto de recepción.',
  'Finish the route and hold your spacing.': 'Termina la ruta y mantén tu espaciado.',
  'When pressure declares': 'Cuando se declare la presión',
  'Scan for the next threat to the pocket.': 'Escanea la siguiente amenaza hacia la bolsa.',
  'Slant': 'Slant (corte diagonal)',
  'Slant · tight press': 'Slant contra cobertura pegada',
  'Flat': 'Flat (zona plana exterior)',
  'Under-flat': 'Flat corto bajo presión',
  'Lion · quick slant': 'Lion · slant rápido',
  'Free release': 'Salida libre',
  'Check and release': 'Revisar y salir a ruta',
  'Clear the end before breaking inside. Show your hands under the outside slant.':
    'Supera al ala defensiva antes de cortar hacia adentro. Muestra las manos debajo del slant exterior.',
  'Take one step, cross inside and show your hands before the outside slant arrives.':
    'Da un paso, cruza hacia adentro y muestra las manos antes de que llegue el slant exterior.',
  'Stay shallow under the press collision. Race to the flat, turn back and keep space to the sideline.':
    'Mantente corto bajo el contacto de presión. Corre al flat, gira y conserva espacio hacia la banda.',
  'Release outside under the slant. Stretch the flat defender and show your numbers before the sideline.':
    'Sal por fuera debajo del slant. Estira al defensor del flat y muestra tus números antes de la banda.',
  'Win inside leverage against press. Flatten the break, clear the hook defender and keep running through the catch.':
    'Gana ventaja interior contra presión. Aplana el corte, supera al defensor del gancho y sigue corriendo al atrapar.',
  'Push to the drawn break. Cut inside with leverage, show your hands in the window and run through the catch.':
    'Empuja hasta el punto de corte dibujado. Corta adentro con ventaja, muestra las manos en la ventana y corre al atrapar.',
  'Leave the five-man protection immediately. Get width, look back and settle as the outlet.':
    'Sal de inmediato de la protección de cinco. Busca amplitud, voltea y ofrécete como salida.',
  'Scan inside out first. With no extra threat, release outside and show your hands.':
    'Escanea de adentro hacia afuera primero. Sin amenaza extra, sal por fuera y muestra las manos.',

  // Pass defense
  'Called pressure': 'Presión llamada (blitz)',
  'Rush the passer': 'Presionar al mariscal',
  'Close on the QB through the free lane.': 'Cierra sobre el QB por el carril libre.',
  'When the QB releases': 'Cuando el QB suelte el balón',
  'Redirect from the rush toward the ball.': 'Redirige tu persecución hacia el balón.',
  'Wall the slant': 'Cerrar el slant por dentro',
  'When the route crosses inside': 'Cuando la ruta cruce hacia adentro',
  'Close the throwing window before breaking to the ball.': 'Cierra la ventana de pase antes de atacar el balón.',
  'Deep middle': 'Centro profundo',
  'QB and seams': 'QB y rutas verticales interiores',
  'Gain depth over the middle.': 'Gana profundidad sobre el centro.',
  'Break toward the catch point.': 'Ataca hacia el punto de recepción.',
  'Deep half': 'Mitad profunda',
  'Deep quarter': 'Cuarto profundo',
  'Outside third': 'Tercio exterior',
  'Deep release': 'Salida profunda',
  'Gain depth over the release.': 'Gana profundidad sobre la salida.',
  'Low help': 'Ayuda baja interior',
  'Weak inside lane': 'Carril interior débil',
  'Work inside under the weak routes.': 'Trabaja por dentro debajo de las rutas débiles.',
  'Flat defender': 'Defensor del flat',
  'Outside release': 'Salida exterior',
  'Widen under the outside route.': 'Abre debajo de la ruta exterior.',
  'When the ball leaves the pocket': 'Cuando el balón salga de la bolsa',
  'Drive to the throw without giving up outside leverage.': 'Ataca el pase sin ceder la ventaja exterior.',
  'Inside hook': 'Gancho interior',
  'Inside release': 'Salida interior',
  'Gain depth inside the flat defender.': 'Gana profundidad por dentro del defensor del flat.',
  'When the inside route enters your zone': 'Cuando la ruta interior entre en tu zona',
  'Squeeze the window and break on the throw.': 'Cierra la ventana y ataca el pase.',

  // Inside Zone offense & defense
  'Give to RB': 'Entregar al corredor',
  'RB at the mesh': 'Corredor en el punto de entrega',
  'The back reaches the mesh': 'El corredor llega al punto de entrega',
  'Take the snap and hand the ball to the RB at the mesh.': 'Recibe el centro y entrega el balón al corredor en el punto de cruce.',
  'Complete the called handoff. Carry out the empty-handed finish.': 'Completa la entrega llamada y continúa el engaño sin balón.',
  'Secure the give': 'Asegurar la entrega',
  'Read WILL before cutting. He is free behind the locked edge.': 'Lee a WILL antes de cortar; queda libre detrás del borde bloqueado.',
  'Read the leverage of the blocks before the cut.': 'Lee la palanca de los bloqueos antes de elegir el corte.',
  'Keep the defender away from the run track.': 'Mantén al defensor lejos del carril de carrera.',
  'Take on the double team': 'Sostener el doble bloqueo',
  'Fight the block': 'Pelear el bloqueo',
  'Widen toward the playside guard.': 'Abre hacia el guardia del lado de la jugada.',
  'Slant toward the ball.': 'Inclínate hacia el balón.',
  'Brace against the block.': 'Afírmate contra el bloqueo.',
  'When the back declares': 'Cuando el corredor decida el carril',
  'Close toward the runner.': 'Cierra sobre el corredor.',
  'Fit against the climb': 'Ajustar contra el bloqueador que sube',
  'Shuffle toward the exchange.': 'Desplázate lateralmente hacia la entrega.',
  'Free run fit': 'Ajuste libre contra carrera',
  'RB (unblocked cut key)': 'RB (clave libre para el corte)',
  'Shuffle toward the mesh; the backside tackle locks DE-W so you are free.':
    'Desplázate hacia la entrega; el tackle opuesto bloquea a DE-W y quedas libre.',
  'Hold backside leverage and close on the runner’s cut.': 'Mantén la ventaja trasera y cierra sobre el corte del corredor.',
  'Shuffle toward the mesh.': 'Desplázate hacia la entrega.',
  'Backside pursuit': 'Persecución trasera',
  'Mesh': 'Punto de entrega',
  'Close down the backside edge.': 'Cierra el borde trasero.',
  'Perimeter support': 'Apoyo perimetral',
  'Outside receiver': 'Receptor exterior',
  'Read the release and close the cushion.': 'Lee la salida y recorta el espacio.',
  'Fold inside toward the run.': 'Ciérrate por dentro hacia la carrera.',
  'Outside fit': 'Ajuste exterior',
  'Slot': 'Receptor interior',
  'Step downhill toward the slot block.': 'Da un paso firme hacia el bloqueo del receptor interior.',
  'Alley support': 'Apoyo de callejón',
  'Read the give from your starting depth.': 'Lee la entrega desde tu profundidad inicial.',
  'Deep pursuit': 'Persecución profunda',
  'Track the back from depth.': 'Sigue al corredor desde profundidad.',
  'Close across the formation toward the cut.': 'Cruza la formación cerrando hacia el corte.',

  // Counter, Lead, Power shared cues
  'Step into your assigned gap.': 'Da el primer paso hacia tu hueco asignado.',
  'The defender crosses your face.': 'El defensor cruza por delante de ti.',
  'Keep your feet moving and stay between him and the runner.': 'Mantén los pies en movimiento y quédate entre él y el corredor.',
  'Hold your lane through the cut.': 'Sostén tu carril durante el corte.',
  'Secure weak A': 'Asegurar el hueco A débil',
  'Weak inside tackle': 'Tackle defensivo interior débil',
  'Snap and work to the middle backer': 'Centrar y subir al apoyador central',
  'Inside shade to middle linebacker': 'Sombra interior hacia el apoyador central',
  'Log the edge': 'Sellar el borde hacia adentro',
  'Fit the spill inside': 'Ajustar el derrame por dentro',
  'Kick out the edge': 'Sacar al defensor del borde',
  'Bend to pressure': 'Salir por fuera ante la presión',
  'Pull and insert': 'Salir en tracción e insertarse',
  'Play-side end': 'Ala defensiva del lado de la jugada',
  'Inside wall, then edge pressure': 'Pared interior y luego presión de borde',
  'The edge attacks the inside shoulder.': 'El defensor del borde ataca tu hombro interior.',
  'The edge stays square outside.': 'El defensor del borde se mantiene cuadrado por fuera.',
  'The tackle and tight end have the linebacker walled off.': 'El tackle y el ala cerrada tienen bloqueado al apoyador.',
  'Seal the end inside so the H can wrap outside.': 'Sella al ala defensiva adentro para que H rodee por fuera.',
  'Fit the end and keep the wrap tight.': 'Choca al ala defensiva y mantén cerrada la vuelta.',
  'Widen the box defender and clear the alley.': 'Abre al defensor de caja y despeja el callejón.',
  'Staff exception. Bend outside to meet the free rusher.': 'Excepción del staff: rodea por fuera para frenar al presionador libre.',
  'Stay with the base call and climb through A.': 'Mantén la jugada base y sube por el hueco A.',
  'Keep the wrap lane clear.': 'Mantén despejado el carril de vuelta.',
  'Close the edge.': 'Cierra el borde exterior.',
  'Fit the scraping linebacker.': 'Bloquea al apoyador que desliza.',
  'Stay on weak tackle': 'Quedarse con el tackle débil',
  'Snap and back-block weak A': 'Centrar y bloquear atrás el hueco A débil',
  'Weak three-technique': 'Técnica 3 del lado débil',
  'Weak inside shade': 'Sombra interior débil',
  'Cut off weak pursuit': 'Cortar la persecución débil',
  'Hinge through weak B': 'Girar y proteger el hueco B débil',
  'Inside threat before the end': 'Amenaza interior antes del borde',
  'Close the inside window.': 'Cierra la ventana interior.',
  'Weak B clears.': 'El hueco B débil queda limpio.',
  'The linebacker scrapes away.': 'El apoyador se desliza hacia el lado de la jugada.',
  'Turn out to check the edge.': 'Gira hacia afuera para revisar el borde.',
  'Stay square across the vacated gap.': 'Quédate cuadrado cubriendo el hueco vacante.',
  'Keep pursuit off the mesh.': 'Mantén la persecución lejos de la entrega.',
  'Widen the tackle': 'Abrir al tackle defensivo',
  'Down block': 'Bloqueo hacia adentro (down block)',
  'Play-side inside tackle': 'Tackle defensivo interior del lado de la jugada',
  'Wash the edge outside': 'Empujar al ala defensiva hacia afuera',
  'Down to second level': 'Bajar y subir al segundo nivel',
  'Inside shade to play-side backer': 'Sombra interior hacia el apoyador del lado de la jugada',
  'Step down beside the guard.': 'Cierra hacia adentro junto al guardia.',
  'The guard secures the down lineman.': 'El guardia asegura al liniero defensivo.',
  'Climb inside the backer.': 'Sube por dentro del apoyador.',
  'Wall him off from the pull lane.': 'Ciérrale el paso hacia el carril del bloqueador que sale.',
  'Release to cutoff': 'Salir a cortar persecución',
  'Backside linebacker': 'Apoyador del lado trasero',
  'Stem past the edge.': 'Supera al defensor del borde.',
  'The tackle hinges back.': 'El tackle gira para proteger atrás.',
  'Work up to the scrape path.': 'Sube hacia la trayectoria del apoyador.',
  'Keep the linebacker behind the runner.': 'Mantén al apoyador detrás del corredor.',
  'Seal backside end': 'Sellar al ala defensiva trasera',
  'Backside edge': 'Borde trasero',
  'Wall the linebacker': 'Bloquear por dentro al apoyador',
  'Close down inside': 'Cerrar hacia adentro',
  'Play-side linebacker': 'Apoyador del lado de la jugada',
  'Wrap outside': 'Rodear por fuera',
  'Wrap through the alley': 'Envolver por el callejón',
  'Puller on the edge': 'Bloqueador saliente en el borde',
  'Follow the puller under the line.': 'Sigue al bloqueador detrás de la línea.',
  'See the kick or log.': 'Lee si el bloqueador saca o sella hacia adentro.',
  'Round the log outside.': 'Rodea por fuera del sello.',
  'Turn tight behind the puller.': 'Gira cerrado detrás del bloqueador.',
  'Lead up to the next linebacker.': 'Guía hasta el siguiente apoyador.',
  'Lead through A/B': 'Abrir paso por hueco A/B',
  'Play-side inside backer': 'Apoyador interior del lado de la jugada',
  'Insert vertically from the I.': 'Insértate verticalmente desde formación I.',
  'The backer fills downhill.': 'El apoyador ataca hacia adelante.',
  'Fit him head-up.': 'Encáralo de frente.',
  'Keep a hip clear for the tailback.': 'Deja una cadera libre para el corredor.',
  'Stalk the perimeter': 'Bloquear en el perímetro',
  'Near support defender': 'Defensor de apoyo cercano',
  'Release with vertical intent.': 'Sal con intención vertical.',
  'The corner settles.': 'El esquinero se planta.',
  'Break down with outside leverage.': 'Controla tus pasos con palanca exterior.',
  'Stay between the defender and the ball.': 'Quédate entre el defensor y el balón.',
  'Give and carry out': 'Entregar y simular engaño',
  'Tailback pocket': 'Bolsa del corredor',
  'Secure the shotgun snap.': 'Asegura el centro en escopeta.',
  'Open away from the point of attack.': 'Abre en sentido opuesto al punto de ataque.',
  'The back reaches the mesh.': 'El corredor llega al punto de entrega.',
  'Put the ball in the near pocket. This is a called run.': 'Coloca el balón en la bolsa cercana; es carrera obligatoria.',
  'Carry the fake away from the run.': 'Continúa el engaño alejándote de la carrera.',
  'Bounce off the log': 'Salir por fuera tras el sello',
  'Counter behind the H': 'Seguir a H en Counter',
  'Follow the fullback': 'Seguir al fullback',
  'Press the A gap': 'Atacar el hueco A',
  'H-back and edge': 'H-back y defensor del borde',
  'Fullback hip': 'Cadera del fullback',
  'Puller and inside wall': 'Bloqueador saliente y pared interior',
  'Jab opposite, then cross the mesh.': 'Da un paso en falso opuesto y cruza la entrega.',
  'Stay downhill into the give.': 'Ataca hacia adelante recibiendo la entrega.',
  'Secure the exchange.': 'Asegura la entrega.',
  'Bend outside behind the wrap.': 'Rodea por fuera detrás de la vuelta.',
  'Cut off the open hip.': 'Corta por la cadera abierta.',
  'Get vertical through the crease.': 'Acelera verticalmente por el carril.',
  'Cover the ball through the finish.': 'Protege el balón hasta el final.',

  // Counter, Lead, Power defense
  'Near blocker': 'Bloqueador cercano',
  'Read the first step.': 'Lee el primer paso.',
  'The line commits to the down block.': 'La línea se compromete al bloqueo interior.',
  'Stay square and work through the near shoulder.': 'Quédate cuadrado y trabaja por el hombro cercano.',
  'Close the cutback.': 'Cierra el recorte trasero.',
  'Set backside edge': 'Fijar el borde trasero',
  'Anchor weak A': 'Anclar el hueco A débil',
  'Squeeze down blocks': 'Apretar los bloqueos interiores',
  'Squeeze the edge': 'Comprimir el borde',
  'Box the edge': 'Contener el borde por fuera',
  'Edge pressure': 'Presión de borde',
  'Spill the kick': 'Derramar el bloqueo saliente',
  'Box the kick': 'Contener el bloqueo saliente',
  'Tight end and puller': 'Ala cerrada y bloqueador saliente',
  'Rush outside the tight end.': 'Presiona por fuera del ala cerrada.',
  'Read the down step.': 'Lee el paso hacia adentro.',
  'The puller turns up.': 'El bloqueador sube al hueco.',
  'The puller arrives.': 'Llega el bloqueador saliente.',
  'Attack the free edge.': 'Ataca el borde libre.',
  'Take the inside half and force the ball wider.': 'Ataca la mitad interior y obliga a la carrera a abrirse.',
  'Keep the outside shoulder clear.': 'Mantén libre el hombro exterior.',
  'Chase the mesh from behind.': 'Persigue la entrega desde atrás.',
  'Maintain the edge fit.': 'Mantén el ajuste del borde.',
  'Inside lever': 'Palanca interior',
  'Spill and replace': 'Derramar y relevar',
  'Fill the front side': 'Llenar el lado frontal',
  'Fullback': 'Fullback',
  'Near guard to puller': 'Guardia cercano al bloqueador saliente',
  'Hold base alignment until the Lead fit is selected.': 'Mantén alineación base hasta seleccionar el ajuste de Lead.',
  'Attack the fullback’s inside hip.': 'Ataca la cadera interior del fullback.',
  'Step downhill.': 'Da un paso firme hacia adelante.',
  'The fullback inserts.': 'El fullback se inserta.',
  'The pull crosses the center.': 'El bloqueador cruza al centro.',
  'Confirm Box, Lever or Spill with the coach.': 'Confirma Contención, Palanca o Derrame con el entrenador.',
  'Hold inside leverage on the plug and force the ball to outside help.':
    'Mantén palanca interior en el hueco y empuja el balón hacia la ayuda exterior.',
  'Force the runner to your overlap.': 'Obliga al corredor a salir hacia tu relevo.',
  'Close downhill on the crease.': 'Cierra hacia adelante sobre el carril.',
  'Keep the runner in the fit.': 'Mantén al corredor dentro del ajuste.',
  'Overlap the spill': 'Relevar por encima del derrame',
  'Scrape for cutback': 'Deslizar para cerrar el recorte',
  'Backside guard and back': 'Guardia trasero y corredor',
  'Read across the backfield.': 'Lee a través del backfield.',
  'The back commits to the run.': 'El corredor se compromete a la carrera.',
  'Work over the top of the fit.': 'Trabaja por encima del ajuste.',
  'Stay inside the runner.': 'Quédate por dentro del corredor.',
  'Close down the near hip.': 'Cierra sobre la cadera cercana.',
  'Scrape behind inside lever': 'Deslizar detrás de la palanca interior',
  'Plug inside the spill': 'Tapar por dentro del derrame',
  'Fit inside-out': 'Ajustar de adentro hacia afuera',
  'Fullback track': 'Trayectoria del fullback',
  'Read the fullback insert and stay square behind inside lever.':
    'Lee la inserción del fullback y mantente cuadrado detrás de la palanca interior.',
  'Stay square to the insert.': 'Mantente cuadrado ante la inserción.',
  'The ball declares.': 'El balón declara su carril.',
  'Scrape over the top behind D-LB-R to close the crease and cutback.':
    'Desliza por encima detrás de D-LB-R para cerrar el carril y el recorte.',
  'Plug the inside crease while the edge spills outside.': 'Tapa el carril interior mientras el borde derrama hacia afuera.',
  'Stay square inside the fullback and close cutback.': 'Mantente cuadrado dentro del fullback y cierra el recorte.',
  'Receiver release to ball': 'Salida del receptor hacia el balón',
  'Hold leverage.': 'Mantén tu ventaja.',
  'The back clears the mesh.': 'El corredor supera el punto de entrega.',
  'Take an inside-out pursuit angle.': 'Toma un ángulo de persecución de adentro hacia afuera.',
  'Stay on the runner’s near hip.': 'Quédate en la cadera cercana del corredor.',
  'Hold cutback support': 'Sostener apoyo contra recorte',
  'Outside lever': 'Palanca exterior',
  'Fullback insert and play-side edge': 'Inserción del fullback y borde del lado de la jugada',
  'Trigger downhill with outside leverage.': 'Ataca hacia adelante con palanca exterior.',
  'D-LB-R holds inside lever on the plug.': 'D-LB-R sostiene palanca interior en el hueco.',
  'Cap the outside hip and force any bounce back inside.': 'Tapa la cadera exterior y devuelve cualquier escape hacia adentro.',
  'Keep the runner inside your outside shoulder.': 'Mantén al corredor por dentro de tu hombro exterior.',
  'Wait for the staff fit call.': 'Espera la llamada de ajuste del staff.',
  'Close the bounce': 'Cerrar el escape exterior',
  'Fit the alley': 'Ajustar el callejón',
  'Clean up the spill': 'Limpiar el derrame',
  'Cap the middle': 'Tapar el centro',
  'Protect the reverse': 'Proteger la jugada reversible',
  'Play outside-in': 'Jugar de afuera hacia adentro',

  // Punt Coverage & Punt Block
  'Receive and punt': 'Recibir y despejar',
  'Snap and protection': 'Centro y protección',
  'Catch the snap at depth.': 'Atrapa el centro a profundidad.',
  'Control the ball.': 'Controla el balón.',
  'Step to the called A-gap landmark.': 'Da el paso hacia la marca del hueco A llamada.',
  'Step straight into the kick.': 'Avanza directo hacia la patada.',
  'Stay deep for the last return lane.': 'Quédate profundo como último hombre del retorno.',
  'Finish the swing behind the shield.': 'Termina el despeje detrás del escudo.',
  'Fold under contain': 'Cerrarse debajo de la contención',
  'Recover outside': 'Recuperar el exterior',
  'Jammer leverage': 'Palanca del bloqueador exterior',
  'Kick signal': 'Señal de despeje',
  'Wait for the kick.': 'Espera a que salga la patada.',
  'Work free of the vice.': 'Libérate del doble marcaje.',
  'Beat the single jammer.': 'Supera al bloqueador individual.',
  'Confirm the double vice.': 'Confirma el doble marcaje.',
  'Confirm the late release.': 'Confirma la salida retrasada.',
  'The ball is kicked.': 'El balón es pateado.',
  'Keep the returner inside.': 'Mantén al regresador por dentro.',
  'Trail the first wave.': 'Sigue la primera ola de cobertura.',
  'Hold the edge.': 'Sostén el borde exterior.',
  'First lane': 'Primer carril',
  'Second lane': 'Segundo carril',
  'Third lane': 'Tercer carril',
  'Cut off': 'Cortar adentro',
  'Stop outside': 'Frenar por fuera',
  'Heavy': 'Pesado interior',
  'Force': 'Forzar adentro',
  'Edge contain': 'Contención de borde',
  'Gunner release and arrival order': 'Salida del gunner y orden de llegada',
  'Protect your gap through the kick.': 'Protege tu hueco hasta el despeje.',
  'The near gunner trails.': 'El gunner cercano viene retrasado.',
  'The near gunner is free.': 'El gunner cercano sale libre.',
  'Point and call the edge.': 'Señala y avisa el cambio al borde.',
  'Take over outside contain.': 'Toma la contención exterior.',
  'Stay inside the gunner.': 'Mantente por dentro del gunner.',
  'Keep the outside arm free.': 'Mantén libre el brazo exterior.',
  'Close to the returner.': 'Cierra hacia el regresador.',
  'Fit inside the edge.': 'Ajusta por dentro del borde.',
  'Snap and cover': 'Centrar y cubrir',
  'Punter': 'Pateador',
  'Deliver the snap.': 'Entrega el centro.',
  'The punt clears protection.': 'El despeje supera la protección.',
  'Release through the middle.': 'Sal por el carril central.',
  'Returner inside shoulder': 'Hombro interior del regresador',
  'Secure your gap.': 'Asegura tu hueco.',
  'Spread into your coverage lane.': 'Ábrete hacia tu carril de cobertura.',
  'Personal protector': 'Protector personal',
  'Inside gap': 'Hueco interior',
  'Set behind the line.': 'Colócate detrás de la línea.',
  'Kick is away.': 'La patada salió.',
  'Follow the middle lane.': 'Sigue el carril central.',
  'Stay behind the coverage wave.': 'Quédate detrás de la ola de cobertura.',
  'Return support': 'Apoyo de devolución',
  'Double vice': 'Doble marcaje (vice)',
  'Peel to return': 'Girar hacia la devolución',
  'Single jam': 'Bloqueo individual',
  'Near gunner': 'Gunner cercano',
  'Wait until the kick.': 'Espera hasta la patada.',
  'Close the two-man bracket.': 'Cierra la pinza de dos jugadores.',
  'Match the outside release.': 'Iguala la salida exterior.',
  'The gunner releases.': 'El gunner sale.',
  'Recover downfield with space.': 'Retrocede campo abajo con espacio.',
  'Screen the return lane.': 'Protege el carril de devolución.',
  'Occupy the protector': 'Ocupar al protector',
  'Peel into the return': 'Girar hacia el bloqueo de retorno',
  'Punt release': 'Salida del despeje',
  'Show pressure in your lane.': 'Muestra presión en tu carril.',
  'Stay clear of the kick team.': 'Mantente alejado del equipo de despeje.',
  'The ball clears the line.': 'El balón cruza la línea.',
  'Turn toward your return lane.': 'Gira hacia tu carril de devolución.',
  'Screen the coverage wave.': 'Bloquea la ola de cobertura.',
  'Field the punt': 'Atrapar el despeje',
  'Ball flight': 'Vuelo del balón',
  'Track the kick.': 'Sigue la trayectoria de la patada.',
  'The ball descends.': 'El balón desciende.',
  'Secure the catch before turning.': 'Asegura la recepción antes de girar.',
  'Press the boundary lane.': 'Ataca el carril hacia la banda.',
  'Snap and anchor': 'Centrar y anclar',
  'Interior gap': 'Hueco interior',
  'Snap to the punter.': 'Centra hacia el pateador.',
  'Interior pressure shows.': 'Se muestra presión interior.',
  'Set the inside wall.': 'Fija la pared interior.',
  'Hold through the kick.': 'Sostén hasta el despeje.',
  'Match the near man': 'Igualar al hombre cercano',
  'Near rusher': 'Presionador cercano',
  'Set at the snap.': 'Plántate al centro.',
  'The overload declares.': 'Se declara la sobrecarga.',
  'Match inside and slide the open gap.': 'Iguala adentro y desliza al hueco abierto.',
  'Keep your assigned gap intact.': 'Mantén intacto tu hueco asignado.',
  'Stay in protection through kick.': 'Permanece en protección hasta el despeje.',
  'Slide to overload': 'Deslizar hacia la sobrecarga',
  'Three-man shield': 'Escudo de tres hombres',
  'Interior rush seam': 'Costura de presión interior',
  'Set at shield depth.': 'Colócate a profundidad de escudo.',
  'The interior rusher declares.': 'Se declara el presionador interior.',
  'Step across and close the overload.': 'Desplázate lateralmente y cierra la sobrecarga.',
  'Stay square on the called landmark.': 'Quédate cuadrado en la marca llamada.',
  'Protect until the ball leaves the foot.': 'Protege hasta que el balón salga del pie.',
  'Pressure the shield seam': 'Presionar la costura del escudo',
  'Release on the snap.': 'Sal al centro.',
  'The wall forms.': 'Se forma la pared.',
  'Recognize the closed slide.': 'Reconoce el deslizamiento cerrado.',
  'Press the interior seam.': 'Ataca la costura interior.',
  'Occupy the blocker in your lane.': 'Ocupa al bloqueador en tu carril.',
  'Break off clear of the punter.': 'Desvíate sin tocar al pateador.',
  'Stay over the top': 'Mantenerse por encima',
  'Hold your depth.': 'Mantén tu profundidad.',
  'Read the ball.': 'Lee el balón.',
  'Stay clear of the rush.': 'Mantente alejado de la presión.',
};

const SIDE_WORD_ES: Record<string, string> = {
  left: 'izquierdo',
  right: 'derecho',
  Left: 'Izquierdo',
  Right: 'Derecho',
};

function translateSidePhrase(text: string): string {
  return text
    .replace(/\bright guard’s outside hip\b/g, 'cadera exterior del guardia derecho')
    .replace(/\bleft guard’s outside hip\b/g, 'cadera exterior del guardia izquierdo')
    .replace(/\bright A gap\b/g, 'hueco A derecho')
    .replace(/\bleft A gap\b/g, 'hueco A izquierdo')
    .replace(/\bcenter\b/g, 'centro')
    .replace(/\bright guard\b/g, 'guardia derecho')
    .replace(/\bleft guard\b/g, 'guardia izquierdo')
    .replace(/\bLeft C gap\b/g, 'Hueco C izquierdo')
    .replace(/\bRight C gap\b/g, 'Hueco C derecho');
}

export function translateFootballPhrase(text: string, lang: FilmLanguage): string {
  if (lang === 'en' || !text) return text;
  if (Object.hasOwn(EXACT_ES, text)) return EXACT_ES[text];

  let m: RegExpMatchArray | null;

  // Dynamic patterns across all 7 families
  if ((m = text.match(/^(Snap|Open) and pull (left|right) at guard depth\.$/))) {
    return `${m[1] === 'Snap' ? 'Centra' : 'Abre'} y sal en tracción hacia la ${m[2] === 'right' ? 'derecha' : 'izquierda'} a profundidad de guardia.`;
  }
  if ((m = text.match(/^Pass outside to ([A-Z0-9-]+) and fold in behind\.$/))) {
    return `Pasa la contención exterior a ${m[1]} y ciérrate detrás.`;
  }
  if ((m = text.match(/^Work inside ([A-Z0-9-]+)\.$/))) {
    return `Trabaja por dentro de ${m[1]}.`;
  }
  if ((m = text.match(/^Far coverage lane (\d+)$/))) {
    return `Carril lejano de cobertura ${m[1]}`;
  }
  if ((m = text.match(/^Secure gap (\d+)$/))) {
    return `Asegurar hueco ${m[1]}`;
  }
  if ((m = text.match(/^Occupy lane (\d+)$/))) {
    return `Ocupar carril ${m[1]}`;
  }
  if ((m = text.match(/^Match ([A-Z0-9-]+)$/))) {
    return `Marcar hombre a hombre a ${m[1]}`;
  }
  if ((m = text.match(/^Carry the release of ([A-Z0-9-]+) with a cushion\.$/))) {
    return `Acompaña la salida de ${m[1]} manteniendo colchón.`;
  }
  if ((m = text.match(/^When ([A-Z0-9-]+) breaks$/))) {
    return `Cuando ${m[1]} haga el corte`;
  }
  if ((m = text.match(/^Stay in phase through the break\.$/))) {
    return 'Mantente en fase durante todo el corte.';
  }
  if ((m = text.match(/^Drive toward the inside break of ([A-Z0-9-]+)\.$/))) {
    return `Ataca hacia el corte interior de ${m[1]}.`;
  }
  if ((m = text.match(/^Stay over ([A-Z0-9-]+) and protect the deep lane\.$/))) {
    return `Mantente sobre ${m[1]} y protege el carril profundo.`;
  }
  if ((m = text.match(/^Attack the set of ([A-Z0-9-]+)\.$/))) {
    return `Ataca la postura de pase de ${m[1]}.`;
  }
  if ((m = text.match(/^Stay between ([A-Z0-9-]+) and the (QB|runner)\.$/))) {
    return `Quédate entre ${m[1]} y el ${m[2] === 'QB' ? 'QB' : 'corredor'}.`;
  }
  if ((m = text.match(/^When ([A-Z0-9-]+) closes$/))) {
    return `Cuando cierre ${m[1]}`;
  }
  if ((m = text.match(/^When ([A-Z0-9-]+) releases$/))) {
    return `Cuando salga ${m[1]}`;
  }
  if ((m = text.match(/^Square up to ([A-Z0-9-]+) and work back to the ball\.$/))) {
    return `Encuádrate ante ${m[1]} y regresa hacia el balón.`;
  }
  if ((m = text.match(/^Stay square against ([A-Z0-9-]+) and find the ball\.$/))) {
    return `Quédate cuadrado contra ${m[1]} y busca el balón.`;
  }
  if ((m = text.match(/^Once ([A-Z0-9-]+) is secured$/))) {
    return `Una vez asegurado ${m[1]}`;
  }
  if ((m = text.match(/^(DT-S widens|NT slants); ([A-Z0-9-]+) overtakes with both hands$/))) {
    const move = m[1] === 'DT-S widens' ? 'DT-S se abre' : 'NT se inclina';
    return `${move}; ${m[2]} toma el control con ambas manos`;
  }
  if ((m = text.match(/^Climb to ([A-Z0-9-]+)\.$/))) {
    return `Sube a bloquear a ${m[1]}.`;
  }
  if ((m = text.match(/^Stay on ([A-Z0-9-]+) as ([A-Z0-9-]+) takes ([A-Z0-9-]+)\.$/))) {
    return `Quédate en ${m[1]} mientras ${m[2]} sube por ${m[3]}.`;
  }
  if ((m = text.match(/^Combo ([A-Z0-9-]+) with ([A-Z0-9-]+) → ([A-Z0-9-]+)$/))) {
    return `Doble bloqueo a ${m[1]} con ${m[2]} → sube a ${m[3]}`;
  }
  if ((m = text.match(/^Combo ([A-Z0-9-]+) with ([A-Z0-9-]+)$/))) {
    return `Doble bloqueo a ${m[1]} con ${m[2]}`;
  }
  if ((m = text.match(/^Hold ([A-Z0-9-]+) · ([A-Z0-9-]+) to ([A-Z0-9-]+)$/))) {
    return `Sostener a ${m[1]} · ${m[2]} sube a ${m[3]}`;
  }
  if ((m = text.match(/^Block ([A-Z0-9-]+)$/))) {
    return `Bloquear a ${m[1]}`;
  }
  if ((m = text.match(/^Climb to ([A-Z0-9-]+)$/))) {
    return `Subir a ${m[1]}`;
  }
  if ((m = text.match(/^Press (.+)$/))) {
    return `Atacar ${translateSidePhrase(m[1])}`;
  }
  if ((m = text.match(/^Meet the QB, take the handoff and press the (.+?)\. (.*)$/))) {
    const rest = m[2].includes('WILL is unblocked')
      ? 'WILL queda libre; corta alejándote de su palanca.'
      : 'Lee los bloqueos antes de elegir un corte.';
    return `Cruza con el QB, recibe la entrega y ataca ${translateSidePhrase(m[1])}. ${rest}`;
  }
  if ((m = text.match(/^(DT-S widens|NT slants toward the ball)\. ([A-Z0-9-]+) takes control with both hands\. Only then does ([A-Z0-9-]+) climb to ([A-Z0-9-]+)\.$/))) {
    const trig = m[1] === 'DT-S widens' ? 'DT-S se abre' : 'NT se inclina hacia el balón';
    return `${trig}. ${m[2]} toma el control con ambas manos. Solo entonces ${m[3]} sube a ${m[4]}.`;
  }
  if ((m = text.match(/^([A-Z0-9-]+) stays on ([A-Z0-9-]+)\. Once secured, ([A-Z0-9-]+) climbs to ([A-Z0-9-]+)\.$/))) {
    return `${m[1]} se queda en ${m[2]}. Una vez asegurado, ${m[3]} sube a ${m[4]}.`;
  }
  if ((m = text.match(/^Hold ([A-Z0-9-]+) with ([A-Z0-9-]+)\. Review the climb with your coach\.$/))) {
    return `Sostén a ${m[1]} con ${m[2]}. Revisa con tu entrenador quién sube.`;
  }
  if ((m = text.match(/^Work with ([A-Z0-9-]+) on ([A-Z0-9-]+)\. One blocker climbs to ([A-Z0-9-]+)\. Confirm who releases\.$/))) {
    return `Trabaja con ${m[1]} sobre ${m[2]}. Uno sube a ${m[3]}. Confirma quién suelta.`;
  }
  if ((m = text.match(/^Secure the ball through contact with ([A-Z0-9-]+|the defender)\.$/))) {
    return `Asegura el balón al contacto con ${m[1] === 'the defender' ? 'el defensor' : m[1]}.`;
  }
  if ((m = text.match(/^Lock ([A-Z0-9-]+) outside\. Do not chase the nose or climb to WILL\.$/))) {
    return `Bloquea a ${m[1]} por fuera. No persigas al nariz ni subas por WILL.`;
  }
  if ((m = text.match(/^Secure the nose alone\. The backside tackle locks ([A-Z0-9-]+)\.$/))) {
    return `Asegura solo al nariz. El tackle opuesto bloquea a ${m[1]}.`;
  }
  if ((m = text.match(/^(Left|Right) ([ABC]) gap$/i))) {
    return `Hueco ${m[2].toUpperCase()} ${SIDE_WORD_ES[m[1]] ?? m[1]}`;
  }
  if ((m = text.match(/^(Left|Right) ([ABC]) gap · (.+)$/i))) {
    return `Hueco ${m[2].toUpperCase()} ${SIDE_WORD_ES[m[1]] ?? m[1]} · ${m[3]}`;
  }
  if ((m = text.match(/^Man · (.+)$/))) {
    return `Hombre a hombre · ${m[1]}`;
  }
  if ((m = text.match(/^Work to ([A-Z0-9-]+)$/))) {
    return `Subir hacia ${m[1]}`;
  }
  if ((m = text.match(/^(Slide|Man) (left|right) · (.+)$/i))) {
    return `${m[1].toLowerCase() === 'slide' ? 'Deslizamiento' : 'Bloqueo hombre'} ${m[2].toLowerCase() === 'right' ? 'derecho' : 'izquierdo'} · ${translateSidePhrase(m[3])}`;
  }
  if (text.startsWith('Key ')) {
    return text
      .replace(/^Key ([A-Z0-9-]+)\./, 'Clave: $1.')
      .replace(/Check MIKE and ([A-Z0-9-]+) inside\./, 'Revisa a MIKE y $1 por dentro.')
      .replace(/Check ([A-Z0-9-]+) inside\./, 'Revisa a $1 por dentro.')
      .replace(/The slant has space\./, 'El slant tiene espacio.')
      .replace(/Take the open flat\./, 'Toma el flat abierto.')
      .replace(/The slant window is closed\./, 'La ventana del slant está cerrada.')
      .replace(/Two high\. Work the double slants on the Lion side\./, 'Dos profundos. Trabaja los slants dobles del lado Lion.')
      .replace(/Reset to the weak Lion pair\./, 'Cambia a la pareja débil Lion.')
      .replace(/Reset to the weak pair\./, 'Cambia a la pareja del lado opuesto.')
      .replace(/The back is clear of protection\./, 'El corredor queda libre de protección.')
      .replace(/Look underneath\./, 'Busca por debajo.')
      .replace(/Look at the flat\./, 'Mira el flat.')
      .replace(/Protect the ball\. Check the rules before attempting a throwaway\./, 'Protege el balón. Revisa las reglas antes de intentar deshacerte del pase.')
      .replace(/No clear staff outlet\. Keep the ball secure and review the next answer\./, 'Sin salida clara del staff. Protege el balón y revisa la siguiente respuesta.')
      .replace(/The staff outlet is unavailable\. Protect the ball and confirm a replacement\./, 'La salida indicada no está disponible. Protege el balón y confirma un reemplazo.')
      .replace(/No safe Lion throw\./, 'Sin pase seguro al lado Lion.')
      .replace(/Check inside separation on the slant\./, 'Revisa separación interior en el slant.')
      .replace(/Check the slant window\./, 'Revisa la ventana del slant.')
      .replace(/Check the flat outside\./, 'Revisa el flat exterior.');
  }
  if (text.includes('Set the back foot') || text.includes('Plant and throw') || text.includes('Stay on the back foot') || text.includes('Gain depth, plant')) {
    return text
      .replace('Stay on the back foot while the receiver clears the jam.', 'Mantente en el pie trasero mientras el receptor supera el contacto.')
      .replace('Plant and throw in rhythm without a hitch.', 'Planta los pies y lanza en ritmo sin paso extra.')
      .replace('Set the back foot and get ready to throw.', 'Planta el pie trasero y prepárate para lanzar.')
      .replace('Gain depth, plant and hitch up in the pocket.', 'Gana profundidad, planta y da un paso corto en la bolsa.')
      .replace('Confirm the read for the current routes.', 'Confirma la lectura para las rutas actuales.');
  }
  // Protection & perimeter block descriptions fallback
  if (/^(Slide|Big-on-big|Half-slide|Full-slide|Scan|Block|Stalk|Wall|Lock|Seal|Protect|Check|Cover)/i.test(text)) {
    return translateSidePhrase(text)
      .replace(/^Slide /i, 'Deslizar ')
      .replace(/^Half-slide /i, 'Medio deslizamiento ')
      .replace(/^Full-slide /i, 'Deslizamiento total ')
      .replace(/^Big-on-big /i, 'Hombre a hombre en línea ')
      .replace(/^Scan /i, 'Escanear ')
      .replace(/^Stalk /i, 'Bloquear en perímetro ')
      .replace(/^Lock /i, 'Fijar bloqueo sobre ')
      .replace(/^Protect /i, 'Proteger ')
      .replace(/^Check /i, 'Revisar ')
      .replace(/^Block /i, 'Bloquear ')
      .replace(/\bto the right\b/gi, 'hacia la derecha')
      .replace(/\bto the left\b/gi, 'hacia la izquierda')
      .replace(/\binside out\b/gi, 'de adentro hacia afuera')
      .replace(/\boutside in\b/gi, 'de afuera hacia adentro')
      .replace(/\bwith no extra threat\b/gi, 'sin amenaza adicional')
      .replace(/\bfor blitz\b/gi, 'ante presión')
      .replace(/\bthrough the whistle\b/gi, 'hasta el silbatazo')
      .replace(/\bA gap\b/g, 'hueco A')
      .replace(/\bB gap\b/g, 'hueco B')
      .replace(/\bC gap\b/g, 'hueco C')
      .replace(/\bD gap\b/g, 'hueco D')
      .replace(/\bright\b/g, 'derecho')
      .replace(/\bleft\b/g, 'izquierdo');
  }
  // Landmarks like "right guard’s outside hip", "left A gap", "center"
  const sideTranslated = translateSidePhrase(text);
  if (sideTranslated !== text) return sideTranslated;

  // Role IDs / short tokens (e.g., "DT-S", "DT-S + RG", "MIKE", "Z", "CB-S", "K-02", "RB") stay canonical
  if (/^[A-Z0-9-]+(?:\s*\+\s*[A-Z0-9-]+)*$/.test(text.trim())) return text;

  // General fallback with explicit bilingual review note if an unanticipated free-text cue appears
  return `${text} (revisar traducción con entrenador bilingüe)`;
}

/**
 * Localize all six teaching fields (job, key, first, trigger, next, finish) plus
 * stable versioned script ID and side-qualified role ID.
 */
export function localizeFilmJob(
  row: FilmRoleRow,
  kind: FilmKind,
  lang: FilmLanguage,
): LocalizedFilmJob {
  const translate = (value: string) => translateFootballPhrase(value, lang);
  return {
    ...row,
    qualifiedId: qualifiedRoleId(row.side, row.id),
    scriptId: scriptIdFor(kind),
    scriptVersion: FILM_SCRIPT_VERSION,
    lang,
    reviewMarker: BILINGUAL_REVIEW_MARKER[lang],
    bilingualReviewRequired: lang === 'es',
    job: translate(row.job),
    key: translate(row.key),
    first: translate(row.first),
    trigger: translate(row.trigger),
    next: translate(row.next),
    finish: translate(row.finish),
  };
}

export function localizeFilmRows(
  rows: FilmRoleRow[],
  kind: FilmKind,
  lang: FilmLanguage,
): LocalizedFilmJob[] {
  return rows.map(row => localizeFilmJob(row, kind, lang));
}

/**
 * Resolve the actual Power puller role ID and bilingual label so coach, player,
 * and family cues always match whether LG, RG (mirrored), or C (center pull) pulls.
 */
export function powerPullerInfo(choices: Record<string, string>, mirrored: boolean): {
  roleId: 'O-C' | 'O-LG' | 'O-RG';
  label: 'C' | 'LG' | 'RG';
  en: string;
  es: string;
} {
  if (choices.backside_gap_protection_rule === 'center_pull_switch_vs_over') {
    return { roleId: 'O-C', label: 'C', en: 'center', es: 'centro' };
  }
  const travel = choices.mirror_puller_convention === 'traveling_puller_athlete';
  const isRG = mirrored && !travel;
  return isRG
    ? { roleId: 'O-RG', label: 'RG', en: 'right guard', es: 'guardia derecho' }
    : { roleId: 'O-LG', label: 'LG', en: 'left guard', es: 'guardia izquierdo' };
}

/**
 * Plain-language family home prompt for all 7 examples, dynamically reflecting
 * the actual Power puller (center vs. guard) in both English and Spanish.
 */
export function localizeFamilyPrompt(
  kind: FilmKind,
  choices: Record<string, string>,
  lang: FilmLanguage,
  mirrored = false,
): string {
  if (kind === 'power') {
    const puller = powerPullerInfo(choices, mirrored);
    return lang === 'es'
      ? `Observen al ${puller.es} cruzar la formación y encontrar el hueco.`
      : `Watch the ${puller.en} cross the formation and find the opening.`;
  }
  const prompts: Record<Exclude<FilmKind, 'power'>, [string, string]> = {
    'inside-zone': [
      'Watch how two blockers work together as the back approaches the line.',
      'Fíjense en cómo dos bloqueadores trabajan juntos cuando se acerca el corredor.',
    ],
    'slant-flat': [
      'Watch which defender moves first and where the safe pass is.',
      'Observen qué defensor se mueve primero y dónde está el pase seguro.',
    ],
    counter: [
      'Watch the runner change direction behind the pulling blocker.',
      'Observen al corredor cambiar de dirección detrás del bloqueador.',
    ],
    lead: [
      'Watch the first back clear a path for the runner.',
      'Observen al primer corredor abrir paso al segundo.',
    ],
    'punt-coverage': [
      'See who keeps the returner from getting outside.',
      'Fíjense en quién evita que el jugador que devuelve salga por fuera.',
    ],
    'punt-block': [
      'Watch how the blockers protect the kicker.',
      'Observen cómo protegen al pateador.',
    ],
  };
  return prompts[kind][lang === 'es' ? 1 : 0];
}
