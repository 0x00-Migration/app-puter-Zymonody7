/*
 * Dopame OS entry point for the Puter backend server.
 */

import { puterClients } from './src/backend/clients';
import { loadConfig } from './src/backend/config';
import { puterControllers } from './src/backend/controllers';
import { puterDrivers } from './src/backend/drivers';
import { installExtensionBridge } from './src/backend/extensionBridge';
import { PuterServer } from './src/backend/server';
import { puterServices } from './src/backend/services';
import { puterStores } from './src/backend/stores';
import { createGracefulShutdown } from './src/backend/util/gracefulShutdown.js';

installExtensionBridge();

const config = loadConfig();
const portEnv = Number(process.env.PORT || process.env.BUN_PORT || process.env.NODE_PORT);
if (Number.isFinite(portEnv) && portEnv > 0) {
    config.port = portEnv;
}

const server = new PuterServer(
    config,
    puterClients,
    puterStores,
    puterServices,
    puterControllers,
    puterDrivers,
);

void (async () => {
    try {
        await server.start();
    } catch (err) {
        console.error('[boot] server failed to start', err);
        process.exit(1);
    }
})();

const shutDownProcess = createGracefulShutdown(server, {
    drainMs: () => 0,
});

process.on('SIGINT', () => void shutDownProcess('SIGINT'));
process.on('SIGTERM', () => void shutDownProcess('SIGTERM'));
