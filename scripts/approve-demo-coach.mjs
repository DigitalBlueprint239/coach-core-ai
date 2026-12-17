import { approveDemoCoach } from './demo-coach.mjs';

await approveDemoCoach(process.argv[2] ?? '');
console.log('Local coach fixture approved. Retry Create Team in the emulator.');
