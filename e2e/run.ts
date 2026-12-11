import { startPanel } from './panel.ts';

const { browser, admin, close } = await startPanel();
try {
  const { setupFlow } = await import('./setup-flow.ts');
  const { publishFlow } = await import('./publish-flow.ts');
  const { readerFlow } = await import('./reader-flow.ts');
  const { importFlow } = await import('./import-flow.ts');
  const { packagesFlow } = await import('./packages-flow.ts');
  const { updateFlow } = await import('./update-flow.ts');
  const { blocksFlow } = await import('./blocks-flow.ts');
  const { interactionsFlow } = await import('./interactions-flow.ts');
  const { appearance } = await import('./appearance.ts');
  await setupFlow(browser, admin);
  await publishFlow(browser, admin);
  await readerFlow(browser, admin);
  await importFlow(browser, admin);
  await packagesFlow(browser, admin);
  await updateFlow(browser, admin);
  // Bloklardan önce: o akış bozuk bir diyagram bırakır, ardından yayın yapılamaz.
  await interactionsFlow(browser, admin);
  await blocksFlow(browser, admin);
  await appearance(browser, admin);
  console.log('Uçtan uca testler geçti.');
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await close();
}
process.exit();
