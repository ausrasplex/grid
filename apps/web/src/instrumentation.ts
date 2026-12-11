// Runs once when the server starts. Brings built-in roles up to date
// with the blocks in this build, so deploying a new stage gives
// existing companies' Owners/Foremen/etc. the new permissions.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  await import("./blocks");
  const { syncSystemRoles } = await import("@grid/block-companies");
  try {
    const changed = await syncSystemRoles();
    if (changed) console.log(`[startup] updated permissions on ${changed} built-in role(s)`);
  } catch (error) {
    // Don't block startup (e.g. before the first migration has run).
    console.error("[startup] couldn't sync built-in roles", error);
  }
  // Business pictures for businesses that had a Branding logo before pictures existed.
  try {
    const { pictureFromExistingLogos } = await import("@grid/block-templates");
    const made = await pictureFromExistingLogos();
    if (made) console.log(`[startup] made ${made} business picture(s) from Branding logos`);
  } catch (error) {
    console.error("[startup] couldn't make business pictures from logos", error);
  }
  // Addresses saved as one line before Grid kept them in parts.
  try {
    const { splitExistingAddresses } = await import("./lib/split-addresses");
    const split = await splitExistingAddresses();
    if (split) console.log(`[startup] split ${split} address(es) into street, suburb, state and postcode`);
  } catch (error) {
    console.error("[startup] couldn't split existing addresses", error);
  }
  // Names typed before Grid kept them with capitals (jobs, quotes, draft invoices, visits, sites, buildings, levels, people, clients, businesses).
  try {
    const { capitaliseJobNames } = await import("./lib/job-name-capitals");
    const changed = await capitaliseJobNames();
    if (changed) console.log(`[startup] put capitals on ${changed} name(s) (jobs, quotes, invoices, visits, sites, people, clients)`);
  } catch (error) {
    console.error("[startup] couldn't put capitals on saved names", error);
  }
  // Every quote on a job (Dec 2026): quotes from before then get one, and old hidden Quoting jobs become ordinary jobs.
  try {
    const { quotesOntoJobs } = await import("@grid/block-quotes");
    const moved = await quotesOntoJobs();
    if (moved.made || moved.opened) console.log(`[startup] put ${moved.made} quote(s) onto new jobs and opened ${moved.opened} Quoting job(s)`);
    if (moved.failed) console.error(`[startup] ${moved.failed} quote(s) couldn't be put onto a job (see above)`);
  } catch (error) {
    console.error("[startup] couldn't put quotes onto jobs", error);
  }
  // Settings › Reports' Standards books move into the Standards Block as each business's books (Dec 2026, docs/standards-block.md "Reports").
  try {
    const { booksToMove, markBooksMoved } = await import("@grid/block-reports");
    const { moveInBusinessBooks } = await import("@grid/block-standards");
    let count = 0;
    for (const [companyId, books] of await booksToMove()) {
      const moved = await moveInBusinessBooks(companyId, books);
      await markBooksMoved(moved, "standards");
      count += moved.size;
    }
    if (count) console.log(`[startup] moved ${count} Standards book(s) from Settings › Reports into Standards`);
  } catch (error) {
    console.error("[startup] couldn't move Standards books into Standards", error);
  }
  // Scheduled jobs (storage clean-up). Failing to start them mustn't stop the app.
  try {
    const { startJobs } = await import("./lib/jobs");
    await startJobs();
  } catch (error) {
    console.error("[startup] couldn't start scheduled jobs", error);
  }
}
