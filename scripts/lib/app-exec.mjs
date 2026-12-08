// Executa um comando dentro do container do app de pé (npm run seed / npm run fixture).
import { compose, dockerOk } from './compose.mjs';
import { repoRoot } from './common.mjs';

export function execInApp(args) {
  const root = repoRoot();
  process.chdir(root);
  if (!dockerOk()) {
    process.stderr.write('Docker não está rodando (docker info falhou).\n');
    process.exit(1);
  }
  const running = compose(['ps', '--status', 'running', '--services']).stdout.split('\n').map((s) => s.trim());
  if (!running.includes('app')) {
    process.stderr.write('ambiente fora do ar: rode npm run up\n');
    process.exit(1);
  }
  const r = compose(['exec', '-T', 'app', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
  process.exit(r.code);
}
