import {localizeFilmJob, translateFootballPhrase, type FilmRoleRow, type LocalizedFilmJob} from '../../../football-core/filmBilingual';
import type {FilmKind} from '../../../football-core/filmInstall';

// Presentation only. The engine's job, role ID, staff choices and approval stay untouched.
type LessonText = LocalizedFilmJob & {incomplete:boolean};
const pending='Traducción pendiente de revisión.';
const fields=['job','key','first','trigger','next','finish','replacement'] as const;

const phrases=new Map([
  ['Hold base alignment until the Lead fit is selected.','Mantén la alineación base hasta elegir el ajuste de Lead.'],
  ['Wait for the staff fit call.','Espera la indicación de ajuste del cuerpo técnico.'],
  ['The staff outlet is unavailable. Protect the ball and confirm a replacement.','La salida indicada no está disponible. Protege el balón y confirma otra opción.'],
  ['Take the point if he comes. If he drops, help inside.','Bloquea al defensor señalado si carga. Si retrocede, ayuda por dentro.'],
  ['Take the edge opposite the slide. Confirm the matchup with the end.','Protege el borde opuesto al deslizamiento. Confirma que te corresponde el ala defensiva.'],
  ['Protect the reverse.','Protege contra la carrera en reversa.'],
  ['Fullback','Corredor de poder (FB)'],
  ['Release on the snap.','Sal en cuanto se centre el balón.'],
  ['Set at the snap.','Colócate en posición en cuanto se centre el balón.'],
  ['If the slant closes, check the flat or an eligible outlet.','Si se cierra el slant, revisa el flat u otra salida habilitada.'],
  ['If the slant closes, check the flat.','Si se cierra el slant, revisa el flat.'],
  ['If the slant closes, reset to the opposite pair.','Si se cierra el slant, vuelve a leer la pareja del lado opuesto.'],
  ['If the slant closes, look for the releasing back.','Si se cierra el slant, busca al corredor que sale a ruta.'],
  ['Protect the ball if the slant closes.','Protege el balón si se cierra el slant.'],
  ['Choose a replacement outlet.','Elige otra salida.'],
  ['Work the Lion side against two high.','Ante dos profundos, lee el lado Lion.'],
  ['Confirm the read for the current routes.','Confirma la lectura de las rutas actuales.'],
  ['Read the strong corner (CB-S) for inside separation. Check the flat against its man if the slant closes.',
    'Lee al esquinero fuerte (CB-S) y busca separación por dentro. Si se cierra el slant, revisa el flat contra su marcador.'],
  ['Cover 2 example. Key the strong corner (CB-S). If he sits on the flat, check SAM inside before throwing the slant. If the corner squeezes the slant, look outside.',
    'Ejemplo de Cover 2. Lee al esquinero fuerte (CB-S). Si se queda en el flat, revisa a SAM por dentro antes de lanzar el slant. Si cierra el slant, mira hacia afuera.'],
  ['Cover 3 example. Key the rotating safety (SS). If he widens with the flat, check SAM inside before throwing behind him. If he sits in the slant lane, check the flat.',
    'Ejemplo de Cover 3. Lee al profundo que rota (SS). Si se abre con el flat, revisa a SAM por dentro antes de lanzar a su espalda. Si cubre el slant, revisa el flat.'],
  ['Cover 4 example. Key the outside linebacker (SAM). If he expands, check MIKE inside and the safety over the slot. If the slant closes, check the flat.',
    'Ejemplo de Cover 4. Lee al apoyador exterior (SAM). Si se abre, revisa a MIKE por dentro y al profundo sobre el slot. Si se cierra el slant, revisa el flat.'],
]);

// Some engine translations recognize a prefix even when the rest is new.
// Preserve canonical identifiers and shared football vocabulary only.
const shared=new Set('Counter Lion Flat Slant flat slant slants back backfield base block control extra fullback gunner interior protector tackle vertical vice'.split(' '));
const identifier=/^[A-Z0-9-]+(?: \+ [A-Z0-9-]+)*$/;
function complete(source:string,translated:string){
  if(!translated.trim()||translated.includes('revisar traducción'))return false;
  if(identifier.test(source))return true;
  if(source===translated)return false;
  const words=new Set(translated.match(/[a-zA-ZÀ-ÿ]{2,}/g));
  return !(source.match(/[a-zA-Z]{2,}/g)??[]).some(word=>
    !identifier.test(word)&&!shared.has(word)&&words.has(word));
}
function quarterbackStep(text:string){
  // The installed cue joins timing, key, inside help and a staff-selected outlet.
  const timing=/^((?:Set the back foot and get ready to throw|Plant and throw in rhythm without a hitch|Stay on the back foot while the receiver clears the jam|Gain depth, plant and hitch up in the pocket)\.) (.+)$/.exec(text);
  if(!timing)return;
  const footwork=translateFootballPhrase(timing[1],'es');
  if(!complete(timing[1],footwork))return;
  const read=/^Key ([A-Z-]+)(?:, then check ([A-Z-]+)(?: and ([A-Z-]+))? inside)?\. (.+)$/.exec(timing[2]);
  if(!read){
    const cue=phrases.get(timing[2]);
    return cue&&footwork+' '+cue;
  }
  const [,key,first,second,rule]=read;
  const outlet=phrases.get(rule);
  if(!outlet)return;
  const help=first?' Luego revisa a '+first+(second?' y a '+second:'')+' por dentro.':'';
  return footwork+' Lee a '+key+'.'+help+' '+outlet;
}

function spanish(source:string,translated:string){
  const exact=phrases.get(source);
  if(exact)return exact;
  const read=/^Read · ([A-Z-]+)$/.exec(source);
  if(read)return 'Lee a '+read[1];
  const covered=/^Covered: ([A-Z-]+) is on the play-side shoulder of ([A-Z-]+), so \2 blocks him\.$/.exec(source);
  if(covered)return covered[1]+' está sobre el hombro de '+covered[2]+' del lado de la jugada. '+covered[2]+' lo bloquea.';
  const step=quarterbackStep(source);
  if(step)return step;
  // An outcome can append a second phrase, including a multi-part route name.
  const target=/^(Key .+?\.) · ([A-Z-]+) (.+)$/.exec(source);
  if(target){
    const reason=translateFootballPhrase(target[1],'es');
    const route=translateFootballPhrase(target[3],'es');
    if(!complete(target[1],reason)||!complete(target[3],route))return;
    return reason+' · '+target[2]+' '+route;
  }
  if(complete(source,translated))return translated;
}

export function lessonText(row:FilmRoleRow,kind:FilmKind,es:boolean):LessonText{
  const result:LessonText={...localizeFilmJob(row,kind,es?'es':'en'),incomplete:false};
  if(!es)return result;
  for(const field of fields){
    const original=row[field];
    if(original===undefined&&field==='replacement')continue;
    const value=original&&spanish(original,result[field]??'');
    if(!value)result.incomplete=true;
    result[field]=value||pending;
  }
  return result;
}
