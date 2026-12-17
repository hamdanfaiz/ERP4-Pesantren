import { buildPtsasReviewBundle, writePtsasReviewBundle, verifyPtsasReviewBundle } from './lib/ptsas-review-bundle.mjs';

const [mode, destination, ...extra] = process.argv.slice(2);
try {
  if (mode === '--plan' && !destination) {
    const { manifest } = buildPtsasReviewBundle();
    console.log(JSON.stringify({ project_ref: manifest.project_ref, migrations: manifest.pending_count,
      bridges: manifest.bridge_count, steps: manifest.steps.length, execution: 'none' }, null, 2));
  } else if ((mode === '--write' || mode === '--verify') && destination && !extra.length) {
    const result = mode === '--write' ? writePtsasReviewBundle(destination) : verifyPtsasReviewBundle(destination);
    console.log(JSON.stringify(result, null, 2));
  } else {
    throw new Error('Use --plan, --write <new-directory>, or --verify <directory>.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
