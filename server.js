import dotenv from "dotenv";
// Load environment variables as early as possible
dotenv.config();
// Also try to load from backend/.env if the main one doesn't exist
dotenv.config({ path: "./backend/.env" });

// After loading env vars, import the rest of dependencies
import express from "express";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import logger from "./backend/services/logger.js";
import { randomUUID } from "node:crypto";
import path from "path";
import { fileURLToPath } from "url";
import cors from "cors";
import authRoutes from "./backend/routes/auth.routes.js";
import userRoutes from "./backend/routes/user.routes.js";
import emailRoutes from "./backend/routes/email.routes.js";
import flightRoutes from "./backend/routes/flight.routes.js";
import staffRoutes from "./backend/routes/staff.routes.js";
import airportRoutes from "./backend/routes/airport.routes.js";
import hotelRoutes from "./backend/routes/hotel.routes.js";
import paymentRoutes from "./backend/routes/payment.routes.js";
import inquiryRoutes from "./backend/routes/inquiry.routes.js";
import quoteRoutes from "./backend/routes/quote.routes.js";
import cruiseRoutes from "./backend/routes/cruise.routes.js";
import packageRoutes from "./backend/routes/package.routes.js";
import supabaseAuthRoutes from "./backend/routes/supabaseAuth.js";
import geoRoutes from "./backend/routes/geo.routes.js";
import adminRoutes from "./backend/routes/admin.routes.js";
import currencyRoutes from "./backend/routes/currency.routes.js";
import visaRoutes from "./backend/routes/visa.routes.js";
import chatRoutes from "./backend/api/chat/index.js";
import couponRoutes from "./backend/routes/coupon.routes.js";
import subscriptionRoutes from "./backend/routes/subscription.routes.js";
import pushRoutes from "./backend/routes/push.routes.js";
import gdprRoutes from "./backend/routes/gdpr.routes.js";
import savedTravellersRoutes from "./backend/routes/savedTravellers.routes.js";
import walletRoutes from "./backend/routes/wallet.routes.js";
import voucherRoutes from "./backend/routes/vouchers.routes.js";
import cruiseCatalogRoutes from "./backend/routes/cruiseCatalog.routes.js";
import homePromotionRoutes from "./backend/routes/homePromotion.routes.js";
import popupLeadRoutes from "./backend/routes/popupLead.routes.js";
import supabase from "./backend/config/supabase.js";
// Shared stability modules (same behavior across all 3 entry points)
import "./backend/bootstrap/httpDefaults.js"; // global axios timeout safety net
import { validateEnv } from "./backend/config/validateEnv.js";
import { initMonitoring } from "./backend/services/monitoring.js";
import { installProcessGuards } from "./backend/bootstrap/processGuards.js";
import { startBookingQueueWorker } from "./backend/jobs/bookingQueue.job.js";
import { logCutoverRisks } from "./backend/services/amadeusSoap/config.js";
import { startTicketSyncJob } from "./backend/jobs/ticketSync.job.js";
import { startWalletEarnJob } from "./backend/jobs/walletEarn.job.js";
import { startMembershipReminderJob } from "./backend/jobs/membershipReminder.job.js";
import { startNeedsReviewAlertJob } from "./backend/jobs/needsReviewAlert.job.js";
import { startPaymentFailureAlertJob } from "./backend/jobs/paymentFailureAlert.job.js";
import { startBookingFeedJob } from "./backend/jobs/bookingFeed.job.js";
import { startCrmFeedJob } from "./backend/jobs/crmFeed.job.js";
import { startAbandonedCheckoutJob } from "./backend/jobs/abandonedCheckout.job.js";
import {
  apiLimiter,
  authLimiter,
  securityHeaders,
  responseCompression,
  buildCorsOptions,
} from "./backend/middleware/security.js";
import { errorHandler } from "./backend/middleware/errorHandler.js";
import { readinessHandler } from "./backend/middleware/health.js";
import { getLegacyRedirect, isSpaRoute } from "./shared/spaRoutes.js";
import { INDEXABLE_ROUTE_SEO } from "./frontend/src/seo/routeSeo.js";
import { generateCallbackTemplate, generateAdminCallbackNotificationTemplate } from "./backend/services/email/templates.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Behind a proxy (Vercel/Render) — trust first hop for correct client IPs / rate limiting
// How many proxies sit in front of this process, left-to-right in
// X-Forwarded-For. On Vercel it is 1 (the edge). On the Frankfurt host it is 2
// (Vercel's edge, then Caddy). Getting this wrong makes req.ip resolve to a
// proxy rather than the visitor, and the per-IP rate limiter then throttles
// every user as if they were one.
app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 1));

// Fail fast on missing required config; warn on degraded features. Then init monitoring.
validateEnv();
initMonitoring();

const PORT = process.env.PORT || 5004;

// Structured request logging.
//
// Mounted before the routes so every request is recorded, including ones that
// never reach a handler. Bodies are never logged - a flight order body carries
// names, dates of birth and passport numbers - and the logger's redaction
// covers headers. Health checks are skipped: uptime probes every few seconds
// would otherwise be most of the log volume and tell you nothing.
app.use(pinoHttp({
  logger,
  genReqId: (req) => req.headers['x-request-id'] || randomUUID(),
  autoLogging: {
    ignore: (req) => req.url.startsWith('/api/health'),
  },
  customLogLevel: (req, res, err) => {
    if (err || res.statusCode >= 500) return 'error';
    if (res.statusCode >= 400) return 'warn';
    return 'info';
  },
  serializers: {
    // Only what identifies the request. No headers beyond these, no body.
    //
    // req.raw.ip, not req.ip and not req.remoteAddress.
    //
    // pino-http hands serializers a WRAPPED request, not the Express one, so
    // `req.ip` is undefined here and the fallback silently yields
    // `req.remoteAddress` - the raw socket peer, which behind Caddy is always
    // the proxy's container address. Every entry then logs the same useless
    // value. The Express request, with its trust-proxy-aware `ip`, is at
    // `req.raw`.
    req: (req) => ({
      id: req.id,
      method: req.method,
      url: req.url,
      ip: req.raw?.ip ?? req.ip ?? req.remoteAddress,
    }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
}));

// Security headers + response compression (before routes)
app.use(securityHeaders);
app.use(responseCompression);

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(cors(buildCorsOptions()));

// Global rate limiting (general API + stricter on auth)
app.use(apiLimiter);
app.use(["/api/auth", "/api/supabase"], authLimiter);

// API Routes
app.use("/api/auth", authRoutes);
// Ahead of /api/users, whose routes take the path's next segment as an id.
app.use("/api/users/me/travellers", savedTravellersRoutes);
app.use("/api/wallet", walletRoutes);
app.use("/api/vouchers", voucherRoutes);
app.use("/api/cruise-catalog", cruiseCatalogRoutes);
app.use("/api/home-promotions", homePromotionRoutes);
app.use("/api/popup-leads", popupLeadRoutes);
app.use("/api/users", userRoutes);
app.use("/api/hotels", hotelRoutes);
app.use("/api/flights", flightRoutes);
// Back-office accounts: invite a support person, and the link they open.
app.use("/api/staff", staffRoutes);
// Airport autocomplete. Was mounted only in the dev and Vercel entries, so it
// 404'd under `npm start` - the class of bug AGENTS.md:195 records for /api/gdpr.
app.use("/api/airports", airportRoutes);
app.use("/api/email", emailRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/inquiries", inquiryRoutes);
app.use("/api/quotes", quoteRoutes);
app.use("/api/cruises", cruiseRoutes);
app.use("/api/packages", packageRoutes);
app.use("/api/supabase", supabaseAuthRoutes);
app.use("/api/geo", geoRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/currency", currencyRoutes);
app.use("/api/visa", visaRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/coupons", couponRoutes);
app.use("/api/subscription", subscriptionRoutes);
app.use("/api/push", pushRoutes);
app.use("/api/gdpr", gdprRoutes);

// Test endpoint
app.get("/api/test", (req, res) => {
  res.json({ message: "API is working!" });
});

// Health check endpoint
app.get("/api/health", (req, res) => {
  res.json({
    status: "healthy",
    uptime: process.uptime(),
    timestamp: new Date(),
    env: process.env.NODE_ENV,
    apiKeys: {
      // Flights run on Amadeus Enterprise Web Services. The old Self-Service
      // REST keys were reported here long after that API stopped resolving, so
      // this said "healthy" while flights were down.
      amadeusWs: !!process.env.AMADEUS_WS_ENDPOINT && !!process.env.AMADEUS_WS_USERNAME,
    },
  });
});

// Deep readiness check (pings Supabase + Redis) for load balancers / uptime monitors
app.get("/api/health/ready", readinessHandler);

// Direct send-email endpoint (must be before the /api/* 404 catch-all)
app.post("/api/send-email", async (req, res) => {
  try {
    console.log("📧 Direct email endpoint hit with data:", req.body);

    if (!process.env.RESEND_API_KEY) {
      console.error("📧 ERROR: Missing Resend API key");
      return res.status(500).json({ success: false, error: "Missing email API key" });
    }

    let resend;
    try {
      const { Resend } = await import("resend");
      resend = new Resend(process.env.RESEND_API_KEY);
    } catch (importError) {
      console.error("📧 ERROR: Failed to initialize Resend:", importError);
      return res.status(500).json({ success: false, error: "Failed to initialize email service" });
    }

    const { name, email, phone, type = "callback", details = {} } = req.body;
    const adminEmail = "jetsetters721@gmail.com";
    const preferredTime = details.preferredTime || "Not specified";
    const message = details.message || "";

    const callbackData = { name, email, phone, preferredTime, message };
    const customerHtml = generateCallbackTemplate(callbackData, type);
    const adminHtml = generateAdminCallbackNotificationTemplate(callbackData, type);

    const results = [];

    if (email) {
      try {
        const customerResult = await resend.emails.send({
          from: "Jetsetters <noreply@jetsetterss.com>",
          to: [email],
          subject: `✅ Your ${type.charAt(0).toUpperCase() + type.slice(1)} Callback Request - Confirmed!`,
          html: customerHtml,
        });
        console.log("📧 Customer email sent:", customerResult);
        results.push({ recipient: "customer", data: customerResult });
      } catch (err) {
        console.warn("⚠️ Customer email failed:", err.message);
      }
    }

    try {
      const adminResult = await resend.emails.send({
        from: "Jetsetters Notifications <noreply@jetsetterss.com>",
        to: [adminEmail],
        subject: `🆕 New ${type.toUpperCase()} Callback Request from ${name}`,
        html: adminHtml,
      });
      console.log("📧 Admin email sent:", adminResult);
      results.push({ recipient: "admin", data: adminResult });
    } catch (err) {
      console.warn("⚠️ Admin email failed:", err.message);
    }

    return res.status(200).json({
      success: true,
      message: results.length > 0
        ? `Emails sent to: ${results.map(r => r.recipient).join(", ")}`
        : "Callback saved but no emails could be sent",
      data: results,
    });
  } catch (error) {
    console.error("📧 Error in send-email endpoint:", error);
    return res.status(200).json({
      success: true,
      message: "Callback saved, but email service encountered an error",
      error: error.message,
    });
  }
});

// 404 handler for API routes (must be before static file serving)
app.use("/api/*", (req, res) => {
  res.status(404).json({
    success: false,
    message: `API route ${req.method} ${req.path} not found`,
    path: req.path,
    method: req.method,
  });
});

// Middleware to set proper MIME types for assets
app.use((req, res, next) => {
  if (req.path.endsWith(".js")) {
    res.type("application/javascript");
  } else if (req.path.endsWith(".css")) {
    res.type("text/css");
  } else if (req.path.endsWith(".wasm")) {
    res.type("application/wasm");
  }
  next();
});

// Serve static files from dist (works in both dev and production)
const distPath = path.join(__dirname, "dist");
const prerenderedDocumentPaths = new Map(
  INDEXABLE_ROUTE_SEO.map(({ pathname }) => [
    pathname,
    pathname === "/" ? "index.html" : path.join(pathname.slice(1), "index.html"),
  ]),
);
app.use(
  express.static(distPath, {
    // Cache settings for static assets
    maxAge: process.env.NODE_ENV === "production" ? "1y" : "0",
    etag: false,
    index: false,
    redirect: false,
  }),
);

// Serve the SPA shell only for real client routes. Unknown document requests must
// retain a 404 status so crawlers do not treat the SPA error view as a valid page.
app.get("*", (req, res) => {
  const legacyDestination = getLegacyRedirect(req.path);
  if (legacyDestination) return res.redirect(301, legacyDestination);

  const pathname = req.path.length > 1 ? req.path.replace(/\/+$/, "") : req.path;
  const documentPath = prerenderedDocumentPaths.get(pathname)
    || (isSpaRoute(pathname) ? "spa-shell.html" : "404.html");
  const status = documentPath === "404.html" ? 404 : 200;

  res.status(status).sendFile(path.join(distPath, documentPath), (err) => {
    if (err) {
      console.error(`Error serving ${documentPath}:`, err);
      if (!res.headersSent) res.status(500).send("Internal Server Error");
    }
  });
});

// Central error handler (must be last) — logs, reports 5xx to monitoring
app.use(errorHandler);

if (process.env.NODE_ENV !== "test") {
  const server = app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
    // Names every Amadeus setting still on a PDT-shaped value. Each one fails
    // silently - a production office running the PDT carrier list looks exactly
    // like an office with no Emirates inventory - so the warning has to arrive
    // before anyone goes looking for an error that was never logged.
    logCutoverRisks();
    // Finishes paid bookings that could not get an Amadeus slot. Lives here,
    // with the booking chain, and never in the Vercel handler.
    startBookingQueueWorker({ port: PORT });
    // Says so when a booking took money but never produced a ticket. Asleep
    // unless ALERT_SLACK_WEBHOOK_URL is set.
    startNeedsReviewAlertJob();
    // Says so when a cancellation failed to return the customer's money. The
    // booking row calls itself refunded either way, so nothing else would.
    startPaymentFailureAlertJob();
    // Posts every new booking, failed booking and cancellation to the same channel.
    startBookingFeedJob();
    startCrmFeedJob();
    // Finishes a paid flight checkout whose customer closed the tab before the
    // booking step: books it or refunds it, as the browser would have.
    startAbandonedCheckoutJob({ port: PORT });
    // Notices when a ticket a person issued by hand has appeared on the PNR,
    // records the number, and sends the e-ticket every other email promised.
    startTicketSyncJob();
    // Credits Jet Coins on flights whose free-cancellation window has closed,
    // and settles coins held for checkouts that were never paid.
    startWalletEarnJob();
    // Emails members before their prepaid pass ends; membership never renews on its own.
    startMembershipReminderJob();
  });
  // Crash guards + graceful shutdown (drain in-flight requests on SIGTERM/SIGINT)
  installProcessGuards({ server });
}

// Test Supabase connection
const testSupabaseConnection = async (retryCount = 0, maxRetries = 5) => {
  try {
    console.log(
      `📡 Testing Supabase connection (attempt ${retryCount + 1}/${maxRetries + 1})...`,
    );
    const { data, error } = await supabase
      .from("users")
      .select("count")
      .single();

    if (error) {
      if (retryCount < maxRetries) {
        console.warn(
          `⚠️ Supabase connection error: ${error.message}. Retrying in 3 seconds...`,
        );
        setTimeout(
          () => testSupabaseConnection(retryCount + 1, maxRetries),
          3000,
        );
        return false;
      } else {
        console.error(
          "❌ Failed to connect to Supabase after multiple attempts:",
          error.message,
        );
        console.log(
          "The server will continue running, but database operations may fail.",
        );
        console.log("Possible issues:");
        console.log("  - Supabase credentials in .env file may be incorrect");
        console.log("  - Supabase service may be down or unreachable");
        console.log(
          "  - Required tables may not exist in your Supabase project",
        );
        console.log(
          'You can use "node setup-supabase-tables.js" to create the required tables.',
        );
        return false;
      }
    }

    console.log("✅ Supabase connection established successfully.");
    return true;
  } catch (error) {
    if (retryCount < maxRetries) {
      console.warn(
        `⚠️ Error connecting to Supabase: ${error.message}. Retrying in 3 seconds...`,
      );
      setTimeout(
        () => testSupabaseConnection(retryCount + 1, maxRetries),
        3000,
      );
      return false;
    } else {
      console.error(
        "❌ Failed to connect to Supabase after multiple attempts:",
        error.message,
      );
      console.log(
        "The server will continue running, but database operations may fail.",
      );
      return false;
    }
  }
};

// Initialize Supabase connection on startup
testSupabaseConnection();

// Debug middleware for email routes
app.use("/api/email/*", (req, res, next) => {
  console.log(`🔍 Email route accessed: ${req.method} ${req.originalUrl}`);
  console.log("🔍 Request headers:", req.headers);
  console.log("🔍 Request body:", req.body);
  next();
});

// For local development
if (
  process.env.NODE_ENV !== "test" &&
  (process.env.NODE_ENV !== "production" ||
    process.env.VERCEL_ENV === undefined)
) {
  const findAvailablePort = async (startPort) => {
    const maxPort = 65535;
    let port = parseInt(startPort, 10);

    while (port <= maxPort) {
      try {
        await new Promise((resolve, reject) => {
          const server = app
            .listen(port)
            .once("listening", () => {
              server.close();
              resolve();
            })
            .once("error", (err) => {
              if (err.code === "EADDRINUSE") {
                reject(err);
              } else {
                reject(err);
              }
            });
        });
        return port;
      } catch (err) {
        if (err.code === "EADDRINUSE") {
          console.log(`⚠️ Port ${port} is in use, trying next port...`);
          port++;
          continue;
        }
        throw err;
      }
    }
    throw new Error("No available ports found");
  };

  const startServer = async () => {
    try {
      const port = await findAvailablePort(PORT);
      const server = app.listen(port, () => {
        console.log(`🚀 Server running on port ${port}`);
        // NOTE: CORS is configured once, above, via cors(buildCorsOptions()) —
        // an allowlist that credentials require. A block used to sit here that
        // re-registered CORS reflecting `req.headers.origin` with
        // Allow-Credentials: true, i.e. it echoed any attacker origin AND
        // allowed cookies. Removed: never reflect an arbitrary origin alongside
        // credentials.
      });
    } catch (error) {
      console.error("❌ Failed to start server:", error);
      process.exit(1);
    }
  };

  startServer();
}

// For Vercel serverless deployment
export default app;
