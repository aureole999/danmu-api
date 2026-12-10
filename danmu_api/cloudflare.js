import upstream from './worker.js';
import { createReadOnlyGateway } from './cloudflare-gateway.js';

export default createReadOnlyGateway(upstream);
