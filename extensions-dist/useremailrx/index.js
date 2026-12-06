import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  try {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  } catch (e) {
    throw mod = 0, e;
  }
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// puter-bridge:@heyputer/backend/src/extensions
var require_extensions = __commonJS({
  "puter-bridge:@heyputer/backend/src/extensions"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/extensions"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/services/email/mailbox.js
var require_mailbox = __commonJS({
  "puter-bridge:@heyputer/backend/src/services/email/mailbox.js"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/services/email/mailbox.js"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/services/email/rawMessage.js
var require_rawMessage = __commonJS({
  "puter-bridge:@heyputer/backend/src/services/email/rawMessage.js"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/services/email/rawMessage.js"] || {};
  }
});

// puter-bridge:@heyputer/backend/src/util/secureCompare.js
var require_secureCompare = __commonJS({
  "puter-bridge:@heyputer/backend/src/util/secureCompare.js"(exports, module) {
    module.exports = globalThis.__puterExtensionBridge["@heyputer/backend/src/util/secureCompare.js"] || {};
  }
});

// extensions/useremailrx/index.ts
var import_extensions = __toESM(require_extensions());
var import_mailbox = __toESM(require_mailbox());
var import_rawMessage = __toESM(require_rawMessage());
var import_secureCompare = __toESM(require_secureCompare());
var USER_EMAIL_CONFIG = import_extensions.extension.config.userEmail;
var INGRESS_SECRET = USER_EMAIL_CONFIG?.secret;
var DEFAULT_FEEDBACK_ADDRESSES = ["fbl", "abuse", "postmaster"];
var FEEDBACK_ADDRESSES = new Set(
  (Array.isArray(USER_EMAIL_CONFIG?.feedbackAddresses) ? USER_EMAIL_CONFIG.feedbackAddresses : DEFAULT_FEEDBACK_ADDRESSES).map((local) => String(local).toLowerCase())
);
var MAX_FEEDBACK_BYTES = 5 * 1024 * 1024;
var isFeedbackAddress = (to) => (0, import_mailbox.isPuterEmailAddress)(to) && FEEDBACK_ADDRESSES.has((0, import_mailbox.puterEmailUsername)(to).toLowerCase());
var readBody = async (req) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks);
};
if (!INGRESS_SECRET) {
  console.warn(
    "[useremailrx] config.userEmail.secret unset - email ingress disabled"
  );
} else {
  import_extensions.extension.post(
    "/email/ingress",
    {
      subdomain: "api"
    },
    async (req, res) => {
      const refuse = (status, how, body) => {
        res.once(
          "finish",
          () => how === "drain" ? req.resume() : req.destroy()
        );
        res.status(status).end(body);
      };
      const presented = req.query.SECRET;
      if (typeof presented !== "string" || !(0, import_secureCompare.secretsEqual)(presented, INGRESS_SECRET)) {
        refuse(403, "close");
        return;
      }
      const size = Number(req.headers["content-length"]);
      if (!Number.isInteger(size) || size <= 0) {
        refuse(411, "close");
        return;
      }
      if (size > import_mailbox.MAX_MESSAGE_BYTES) {
        refuse(413, "close");
        return;
      }
      const stores = import_extensions.extension.import("store");
      const services = import_extensions.extension.import("service");
      const to = String(req.query.to ?? "");
      let content = req;
      if (isFeedbackAddress(to)) {
        if (size > MAX_FEEDBACK_BYTES) {
          refuse(413, "close");
          return;
        }
        const raw = await readBody(req);
        const event = {
          to,
          from: typeof req.query.from === "string" ? req.query.from : null,
          raw,
          handled: false
        };
        await import_extensions.extension.import("client").event.emitAndWait("email.ingress.feedback", event, {});
        if (event.handled) {
          res.end();
          return;
        }
        content = raw;
      }
      const user = await stores.user.getByUsername(
        (0, import_mailbox.puterEmailUsername)(to)
      );
      if (!user) {
        refuse(404, "drain");
        return;
      }
      if ((0, import_mailbox.isTempUser)(user)) {
        if (content === req) req.resume();
        res.end();
        return;
      }
      let head;
      if (Buffer.isBuffer(content)) {
        head = (0, import_rawMessage.headBlockOf)(content);
        if (head.length > import_rawMessage.MAX_HEADER_BYTES) {
          refuse(413, "drain");
          return;
        }
      } else {
        const block = await (0, import_rawMessage.readHeadBlock)(req, import_rawMessage.MAX_HEADER_BYTES);
        if (!block) {
          refuse(413, "close");
          return;
        }
        head = block.head;
        if (block.spent) content = head;
      }
      let reading = Buffer.isBuffer(content) ? Promise.resolve(content) : null;
      const check = {
        to,
        envelopeFrom: typeof req.query.mailfrom === "string" && req.query.mailfrom ? req.query.mailfrom : null,
        head,
        size: Buffer.isBuffer(content) ? content.length : size,
        readMessage: () => reading ??= readBody(req),
        allow: true,
        message: null,
        senderAuth: null
      };
      const meta = {};
      await import_extensions.extension.import("client").event.emitAndWait("email.ingress.validate", check, meta, {
        revertOnFailure: ["allow", "message", "senderAuth"]
      });
      if (meta.listener_failed) {
        console.warn(
          "[useremailrx] an email.ingress.validate listener failed; filing the message without its check"
        );
      }
      if (check.allow === false) {
        refuse(422, "drain", (0, import_mailbox.refusalReasonText)(check.message));
        return;
      }
      const newHead = (0, import_mailbox.stampSenderAuth)(head, check.senderAuth);
      const whole = reading ? await reading : null;
      let stored = whole ?? req;
      let storedSize = check.size;
      if (newHead !== head) {
        stored = whole ? Buffer.concat([newHead, whole.subarray(head.length)]) : (0, import_rawMessage.replaceHead)(req, head.length, newHead);
        storedSize = check.size - head.length + newHead.length;
      }
      await (0, import_mailbox.storeInboxMessage)(services.fs, user, {
        subject: req.query.subject,
        content: stored,
        size: storedSize
      });
      res.end();
    }
  );
}
