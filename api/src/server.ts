import { createApp } from './app.ts';
import { createServices } from './services.ts';

const services = await createServices();
const port = Number(process.env.PORT ?? 4000);
const server = createApp(services).listen(port, () => console.log(`HireMatch API on port ${port}, embeddings by ${services.embedder.model}`));

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => server.close(() => services.db.end().then(() => process.exit(0))));
}
