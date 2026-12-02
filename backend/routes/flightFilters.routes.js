import express from "express";
import rateLimit from "express-rate-limit";
import chatbotConfig from "../config/chatbot.js";
import { pageContext, readFlightFilters } from "../services/flightFilterAi.js";

const FAILURE_COPY = "Couldn't read that, please use the filters.";
const RATE_LIMIT_COPY = "Too many requests. Please wait a minute and try again.";
const MAX_TEXT_LENGTH = 300;

const router = express.Router();

const limiter = rateLimit({
  windowMs: chatbotConfig.rateLimit.windowMs,
  max: chatbotConfig.rateLimit.messagesPerMinute,
  message: { error: RATE_LIMIT_COPY },
  standardHeaders: true,
  legacyHeaders: false,
});

router.post("/", limiter, async (req, res) => {
  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text || text.length > MAX_TEXT_LENGTH) {
    return res.status(400).json({ error: `Please type between 1 and ${MAX_TEXT_LENGTH} characters.` });
  }

  const context = pageContext(req.body?.context);
  if (!context) return res.status(400).json({ error: FAILURE_COPY });

  try {
    return res.json(await readFlightFilters(text, context));
  } catch (error) {
    console.error("flight-filters failed:", error.message);
    return res.status(503).json({ error: FAILURE_COPY });
  }
});

export default router;
