// Started by npm run demo:v4 inside the two loopback emulators, never by a normal build.
import { server, app } from './v4-emulator.mjs';

await server.listen();
console.log('Local, synthetic coaching demo at', app);
console.log('Register a fictional @example.test account. In a second terminal from this repository run');
console.log('node scripts/approve-demo-coach.mjs YOUR_ADDRESS@example.test');
console.log('Then retry Create Team. This helper connects only to the local Auth emulator.');
console.log('Stop with Ctrl+C. Emulator accounts and team records are temporary.');
