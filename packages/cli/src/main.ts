import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { CORE_VERSION } from '@cfblog/core';
import { z } from 'zod';
import { CliError, type CloudflareAccount } from './account.ts';
import { backup, restore } from './backup.ts';
import { CfAccount } from './cf-account.ts';
import { CfError, CfProcess } from './cf-process.ts';
import { type Deps, install } from './install.ts';
import { readPackageFiles } from './package-files.ts';
import { type Prompter, TerminalPrompter } from './prompter.ts';
import { update } from './update.ts';
import { web } from './web.ts';

const HELP = `cfblog ${CORE_VERSION}

  cfblog install            Blogu Cloudflare hesabınıza kurar
  cfblog update             Kurulu blogu bu sürüme günceller
  cfblog backup [klasör]    İçeriği bu bilgisayara indirir
  cfblog restore <klasör>   Yedeği boş bir kuruluma yükler

  --dry-run                 install ve update: hiçbir şey değiştirmeden dener
`;

const whoamiSchema = z.object({
  authenticated: z.boolean(),
  email: z.string().nullish(),
});

async function connect(prompter: Prompter): Promise<CloudflareAccount> {
  const cf = new CfProcess();
  const whoami = () => cf.json(whoamiSchema, ['auth', 'whoami', '--json']);
  let user = await whoami().catch(() => null);
  if (!user?.authenticated) {
    prompter.say('Cloudflare hesabınıza giriş yapın.');
    await cf.interactive(['auth', 'login']);
    user = await whoami();
  }
  const accounts = await cf.json(z.array(z.object({ id: z.string(), name: z.string() })), [
    'accounts',
    'list',
  ]);
  let account = accounts[0];
  if (accounts.length > 1) {
    accounts.forEach(({ name }, i) => prompter.say(`  ${i + 1}. ${name}`));
    account = accounts[Number(await prompter.ask('Hangi hesap?', '1')) - 1];
  }
  if (!account) throw new CliError('Cloudflare hesabı seçilemedi.');
  cf.useAccount(account.id);
  return new CfAccount(cf, account.id, user.email ?? '');
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      'dry-run': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
      version: { type: 'boolean', short: 'v', default: false },
    },
  });
  const [command, folder] = positionals;
  const commands: Readonly<Record<string, (deps: Deps) => Promise<void>>> = {
    install: (deps) => install(deps, { dryRun: values['dry-run'] }),
    update: (deps) => update(deps, { dryRun: values['dry-run'] }),
    backup: (deps) => backup(deps, folder),
    restore: (deps) => restore(deps, folder),
  };
  if (values.version) {
    console.log(CORE_VERSION);
    return;
  }
  const run = command === undefined || values.help ? undefined : commands[command];
  if (!run) {
    console.log(HELP);
    if (command !== undefined && !values.help) process.exitCode = 1;
    return;
  }
  const prompter = new TerminalPrompter();
  const here = dirname(fileURLToPath(import.meta.url));
  const files = await readPackageFiles(join(here, 'files'));
  await run({ account: await connect(prompter), prompter, web, files });
}

main().catch((error: unknown) => {
  const isExpected = error instanceof CliError || error instanceof CfError;
  console.error(isExpected ? `\n${error.message}` : error);
  if (error instanceof CfError) {
    console.error('\nKomutu yeniden çalıştırabilirsiniz. Tamamlanan adımlar tekrarlanmaz.');
  }
  process.exitCode = 1;
});
