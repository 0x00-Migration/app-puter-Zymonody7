/*
 * Exposes live backend singletons and utilities to dynamically loaded
 * extensions in extensions-dist/ so they share the exact same
 * extensionStore, Context, and service containers as the bundled server.
 */

import * as core from './core/index.js';
import * as coreHttp from './core/http/index.js';
import * as exportsMod from './exports.js';
import * as extensionsMod from './extensions.js';
import * as driversTypes from './drivers/types.js';
import * as driversMeta from './drivers/meta.js';
import * as meteringConsts from './services/metering/consts.js';
import * as meteringUtils from './services/metering/utils.js';
import * as servicesTypes from './services/types.js';
import * as mailbox from './services/email/mailbox.js';
import * as rawMessage from './services/email/rawMessage.js';
import * as userDetails from './util/userDetails.js';
import * as appIcon from './util/appIcon.js';
import * as boundedTtlMap from './util/boundedTtlMap.js';
import * as mediaSniff from './util/mediaSniff.js';
import * as nativeImport from './util/nativeImport.js';
import * as aiProviderKey from './util/aiProviderKey.js';
import * as concurrency from './util/concurrency.js';
import * as secureCompare from './util/secureCompare.js';
import * as localDiskS3 from './clients/s3/LocalDiskS3Client.js';
import * as s3ObjectStore from './stores/fs/S3ObjectStore.js';
import * as permissionStore from './stores/permission/PermissionStore.js';

export function installExtensionBridge(): void {
    const bridge: Record<string, unknown> = {
        '@heyputer/backend/src/core': core,
        '@heyputer/backend/src/core/http': coreHttp,
        '@heyputer/backend/src/exports': exportsMod,
        '@heyputer/backend/src/extensions': extensionsMod,
        '@heyputer/backend/src/drivers/types': driversTypes,
        '@heyputer/backend/src/drivers/meta': driversMeta,
        '@heyputer/backend/src/services/metering/consts': meteringConsts,
        '@heyputer/backend/src/services/metering/utils': meteringUtils,
        '@heyputer/backend/src/services/types.js': servicesTypes,
        '@heyputer/backend/src/services/email/mailbox.js': mailbox,
        '@heyputer/backend/src/services/email/rawMessage.js': rawMessage,
        '@heyputer/backend/src/util/userDetails.js': userDetails,
        '@heyputer/backend/src/util/appIcon.js': appIcon,
        '@heyputer/backend/src/util/boundedTtlMap.js': boundedTtlMap,
        '@heyputer/backend/src/util/mediaSniff.js': mediaSniff,
        '@heyputer/backend/src/util/nativeImport.js': nativeImport,
        '@heyputer/backend/src/util/aiProviderKey.js': aiProviderKey,
        '@heyputer/backend/src/util/concurrency.js': concurrency,
        '@heyputer/backend/src/util/secureCompare.js': secureCompare,
        '@heyputer/backend/src/clients/s3/LocalDiskS3Client.js': localDiskS3,
        '@heyputer/backend/src/stores/fs/S3ObjectStore': s3ObjectStore,
        '@heyputer/backend/src/stores/permission/PermissionStore.js': permissionStore,
    };
    (globalThis as Record<string, unknown>).__puterExtensionBridge = bridge;
}
