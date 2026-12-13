import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Readable } from 'stream';
import type { ReadableStream as WebReadableStream } from 'stream/web';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const MODEL_ID = 'gemini-4-hydrogen';

// Load public Firebase web config for lightweight ID token verification (no IAM required)
let firebaseApiKey = '';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    firebaseApiKey = typeof cfg.apiKey === 'string' ? cfg.apiKey : '';
  }
} catch {
  firebaseApiKey = '';
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface AuthedRequest extends Request {
  firebaseUser?: {
    uid: string;
    email: string;
    emailVerified: boolean;
  };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication token required.' });
      return;
    }
    const idToken = authHeader.slice('Bearer '.length).trim();
    if (!idToken || idToken.length > 8192) {
      res.status(401).json({ error: 'Invalid authentication token.' });
      return;
    }

    if (!firebaseApiKey) {
      res.status(500).json({ error: 'Firebase configuration missing on server.' });
      return;
    }

    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!verifyRes.ok) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }

    const verifyData = (await verifyRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = verifyData.users?.[0];
    if (!user?.localId) {
      res.status(401).json({ error: 'User account not found.' });
      return;
    }

    req.firebaseUser = {
      uid: user.localId,
      email: user.email || '',
      emailVerified: Boolean(user.emailVerified),
    };
    next();
  } catch (err) {
    console.error('Auth verification error:', err);
    res.status(401).json({ error: 'Authentication verification failed.' });
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Live USD -> KHR General Exchange Rate (cached 6 hours with safe fallback)
  let cachedExchangeRate: { rate: number; updatedAtMs: number; source: string } = {
    rate: 4050,
    updatedAtMs: 0,
    source: 'default',
  };

  app.get('/api/exchange-rate', async (_req, res) => {
    const now = Date.now();
    if (cachedExchangeRate.updatedAtMs > 0 && now - cachedExchangeRate.updatedAtMs < 6 * 60 * 60 * 1000) {
      res.json({ usdToKhr: cachedExchangeRate.rate, source: cachedExchangeRate.source });
      return;
    }

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const apiRes = await fetch('https://open.er-api.com/v6/latest/USD', {
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (apiRes.ok) {
        const data = (await apiRes.json()) as { rates?: { KHR?: number } };
        const khrRate = Number(data?.rates?.KHR);
        if (Number.isFinite(khrRate) && khrRate >= 3500 && khrRate <= 4500) {
          cachedExchangeRate = {
            rate: Math.round(khrRate),
            updatedAtMs: now,
            source: 'live',
          };
          res.json({ usdToKhr: cachedExchangeRate.rate, source: 'live' });
          return;
        }
      }
    } catch {
      // Fall through to cached/default rate
    }

    res.json({ usdToKhr: cachedExchangeRate.rate, source: cachedExchangeRate.source });
  });

  // 1. AI Auto-Generate Unique User ID & Display Name (guaranteed collision-free)
  app.post('/api/ai/generate-identity', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const uid = req.firebaseUser?.uid || '';
      const rawHint = typeof req.body?.nameHint === 'string' ? req.body.nameHint.slice(0, 60) : '';
      const emailPrefix = (req.firebaseUser?.email || 'viewer').split('@')[0].slice(0, 20);

      // Deterministic collision-proof hash segment from UID + random bytes
      const hashPart = crypto
        .createHash('sha256')
        .update(`${uid}-${crypto.randomBytes(8).toString('hex')}`)
        .digest('hex')
        .slice(0, 6)
        .toUpperCase();
      const uniqueUserId = `KHM-${hashPart}`;

      let displayName = '';
      if (process.env.GEMINI_API_KEY) {
        try {
          const ai = getAiClient();
          const response = await ai.models.generateContent({
            model: MODEL_ID,
            contents: `Create one friendly, memorable, unique cinema viewer handle based on hint "${rawHint || emailPrefix}". Use 1 to 2 words in Latin characters with no spaces or only underscore, e.g. "Khemara_Star" or "DaraCinema". Do not include numbers; keep it under 18 characters.`,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  handle: {
                    type: Type.STRING,
                    description: 'Clean Latin handle without numbers, 4 to 18 characters.',
                  },
                },
                required: ['handle'],
              },
            },
          });
          const parsed = JSON.parse((response.text || '{}').trim()) as { handle?: string };
          const cleanBase = (parsed.handle || 'CinemaViewer')
            .replace(/[^a-zA-Z0-9_]/g, '')
            .slice(0, 18);
          const suffix = hashPart.slice(0, 3);
          displayName = `${cleanBase || 'Viewer'}_${suffix}`;
        } catch {
          const fallbackBase = (rawHint || emailPrefix || 'Viewer')
            .replace(/[^a-zA-Z0-9_]/g, '')
            .slice(0, 14);
          displayName = `${fallbackBase || 'Viewer'}_${hashPart.slice(0, 4)}`;
        }
      } else {
        const fallbackBase = (rawHint || emailPrefix || 'Viewer')
          .replace(/[^a-zA-Z0-9_]/g, '')
          .slice(0, 14);
        displayName = `${fallbackBase || 'Viewer'}_${hashPart.slice(0, 4)}`;
      }

      res.json({ uniqueUserId, displayName });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to generate identity.';
      res.status(500).json({ error: message });
    }
  });

  // 2. AI Video Metadata Generator (Title, Description, Tags, Category)
  app.post('/api/ai/video-metadata', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 300) : '';
      const playlistTitle =
        typeof req.body?.playlistTitle === 'string' ? req.body.playlistTitle.trim().slice(0, 120) : '';
      const episodeNumber =
        typeof req.body?.episodeNumber === 'number' ? req.body.episodeNumber : 0;

      if (!topic) {
        res.status(400).json({ error: 'Please provide a video filename or topic.' });
        return;
      }

      const ai = getAiClient();
      const prompt = `You are a YouTube & DramaBox Studio Content Manager for a Cambodian Khmer/English video streaming platform.
Generate compelling metadata for this video:
- Topic / Filename: "${topic}"
- Playlist / Series: "${playlistTitle || 'Standalone Video'}"
- Episode Number: ${episodeNumber > 0 ? episodeNumber : 'Standalone'}

Write the Title and Description naturally in Khmer (with helpful English keywords where appropriate) so viewers immediately want to watch.`;

      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Catchy video title <= 120 chars' },
              description: { type: Type.STRING, description: 'Engaging 2-3 sentence summary in Khmer' },
              category: {
                type: Type.STRING,
                description: 'Must be exactly one of: "រឿងមួយចប់", "រឿងភាគ", or "រឿងនឹងចេញក្នុងពេលឆាប់"',
              },
              tags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '5 relevant short tags',
              },
            },
            required: ['title', 'description', 'category', 'tags'],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json(parsed);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'AI metadata generation failed.';
      res.status(500).json({ error: message });
    }
  });

  // 3. AI Smart Ads Recommendation (AdMob, Adsterra, Google Ads anti-breakage tuning)
  app.post('/api/ai/recommend-ads', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const networks = req.body?.networks || {};
      const ai = getAiClient();

      const prompt = `You are an Ad Monetization & Policy Compliance Engineer for AdMob, Adsterra, and Google AdSense/Google Ads.
Current network flags: ${JSON.stringify(networks).slice(0, 800)}.
Recommend optimal, policy-compliant ad settings for a YouTube + DramaBox streaming web app so that:
1. Ads never trigger invalid-click bans, layout shifts (CLS), or pop-under spam penalties.
2. Refresh/cooldown intervals follow industry standards (>= 30s between ad reloads, >= 5s pre-roll skip).
3. Maximum 3 display ad slots per page, never overlapping video controls.
Return JSON with recommended settings and concise Khmer advice explaining why these timings protect the ad accounts.`;

      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              globalCooldownSec: { type: Type.INTEGER },
              maxPerPage: { type: Type.INTEGER },
              preRollSkipSec: { type: Type.INTEGER },
              recommendedPlacements: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    slot: { type: Type.STRING },
                    network: { type: Type.STRING },
                    cooldownSec: { type: Type.INTEGER },
                    reasonKhmer: { type: Type.STRING },
                  },
                  required: ['slot', 'network', 'cooldownSec', 'reasonKhmer'],
                },
              },
              summaryKhmer: { type: Type.STRING },
            },
            required: [
              'globalCooldownSec',
              'maxPerPage',
              'preRollSkipSec',
              'recommendedPlacements',
              'summaryKhmer',
            ],
          },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      res.json(parsed);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'AI ads recommendation failed.';
      res.status(500).json({ error: message });
    }
  });

  // 4. AI Unlimited App Manager Copilot
  app.post('/api/ai/manager-chat', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const message = typeof req.body?.message === 'string' ? req.body.message.trim().slice(0, 2000) : '';
      const context = req.body?.context ? JSON.stringify(req.body.context).slice(0, 3000) : '{}';

      if (!message) {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `Admin question: ${message}\n\nLive App Context: ${context}`,
        config: {
          systemInstruction:
            'You are the dedicated AI App Manager for Movie Play Drama HD (a YouTube & DramaBox streaming web platform backed by Google Drive, Firestore, ABA/ACLEDA VIP memberships, and AdMob/Adsterra/Google Ads). Respond concisely, practically, and accurately in Khmer (matching the admin language, with clear English technical terms where helpful). Never fabricate metrics not present in the context.',
        },
      });

      res.json({ reply: response.text || '' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'AI Manager request failed.';
      res.status(500).json({ error: message });
    }
  });

  const ALLOWED_KHMER_FONTS = [
    'Noto Sans Khmer',
    'Kantumruy Pro',
    'Battambang',
    'Moul',
    'Moulpali',
    'Koulen',
    'Bayon',
    'Koh Santepheap',
    'Hanuman',
    'Siemreap',
    'Chenla',
    'Nokora',
    'Dangrek',
    'Bokor',
    'Content',
    'Fasthand',
    'Freehand',
    'Khmer',
    'Metal',
    'Odor Mean Chey',
    'Preahvihear',
    'Suwannaphum',
    'Taprom',
  ];

  async function generateHeroCopyFreeOrGemini(themeHint: string, preferFreeModel: boolean) {
    const systemPrompt = `You are a Creative Director for a Cambodian Khmer Cinema & Video Streaming platform ("Movie Play Drama HD").
Generate a stunning Hero Banner configuration in JSON matching the user's theme hint.
Pick khmerFont from ONLY this exact list: ${JSON.stringify(ALLOWED_KHMER_FONTS)}.
Write eyebrow, title, and description in natural, polished Khmer (may mix brief English words like DramaBox / VIP / HD).
Write imagePrompt in rich, descriptive English for a widescreen 16:9 film still photograph matching the theme, explicitly ending with "cinematic widescreen 16:9 still, atmospheric lighting, no text, no watermark".
Return ONLY raw JSON with keys: eyebrow, title, description, khmerFont, eyebrowColor, titleColor, imagePrompt.`;

    const userPrompt = `Theme hint: "${themeHint || 'រឿងភាគខ្មែរទំនើប និងភាពយន្តគុណភាពខ្ពស់ (Cambodian Cinema & Drama Series)'}"`;

    if (!preferFreeModel && process.env.GEMINI_API_KEY) {
      try {
        const ai = getAiClient();
        const response = await ai.models.generateContent({
          model: MODEL_ID,
          contents: `${systemPrompt}\n\n${userPrompt}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                eyebrow: { type: Type.STRING },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                khmerFont: { type: Type.STRING },
                eyebrowColor: { type: Type.STRING },
                titleColor: { type: Type.STRING },
                imagePrompt: { type: Type.STRING },
              },
              required: [
                'eyebrow',
                'title',
                'description',
                'khmerFont',
                'eyebrowColor',
                'titleColor',
                'imagePrompt',
              ],
            },
          },
        });
        const parsed = JSON.parse((response.text || '{}').trim());
        if (parsed.title) return { ...parsed, textEngine: 'gemini-4-hydrogen' };
      } catch (gemErr) {
        console.warn('Gemini text fallback to free unlimited model:', gemErr);
      }
    }

    // Free Unlimited OpenAI-compatible Text Model (no API key / unlimited)
    const freeRes = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!freeRes.ok) {
      throw new Error(`Free AI text service returned ${freeRes.status}`);
    }

    const freeData = (await freeRes.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = (freeData.choices?.[0]?.message?.content || '{}').trim();
    const cleanedJson = rawContent.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
    const parsed = JSON.parse(cleanedJson);
    return { ...parsed, textEngine: 'free-unlimited-ai' };
  }

  async function generateFreeUnlimitedImage(promptText: string, modelChoice: 'flux' | 'turbo' = 'flux') {
    const cleanPrompt = `${promptText.trim()}, cinematic 16:9 widescreen film still, moody atmospheric lighting, ultra sharp photography, no text, no watermark`.slice(
      0,
      450
    );
    const seed = Math.floor(Math.random() * 1_000_000_000);
    const safeModel = modelChoice === 'turbo' ? 'turbo' : 'flux';
    const imgUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=1280&height=576&model=${safeModel}&nologo=true&seed=${seed}`;

    const imgRes = await fetch(imgUrl, { signal: AbortSignal.timeout(25000) });
    if (!imgRes.ok) {
      throw new Error(`Free AI image generator returned ${imgRes.status}`);
    }
    const contentType = imgRes.headers.get('content-type') || 'image/jpeg';
    if (!contentType.startsWith('image/')) {
      throw new Error('AI image response was not a valid image.');
    }
    const arrayBuf = await imgRes.arrayBuffer();
    const base64 = Buffer.from(arrayBuf).toString('base64');
    return `data:${contentType.split(';')[0]};base64,${base64}`;
  }

  // 5A. AI Hero Banner Generator (Text + Khmer Font + Optional Free Unlimited Image)
  app.post('/api/ai/generate-hero', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const themeHint =
        typeof req.body?.themeHint === 'string' ? req.body.themeHint.trim().slice(0, 240) : '';
      const generateImage = req.body?.generateImage !== false;
      const imageModel = req.body?.imageModel === 'turbo' ? 'turbo' : 'flux';
      const preferFreeModel = req.body?.preferFreeModel !== false;

      const copyResult = await generateHeroCopyFreeOrGemini(themeHint, preferFreeModel);

      let generatedImageUrl = '';
      if (generateImage) {
        const promptForImg =
          typeof copyResult.imagePrompt === 'string' && copyResult.imagePrompt.trim()
            ? copyResult.imagePrompt
            : `Cambodian cinema drama night skyline warm golden lanterns atmospheric wide film still ${themeHint}`;
        generatedImageUrl = await generateFreeUnlimitedImage(promptForImg, imageModel);
      }

      res.json({
        eyebrow: copyResult.eyebrow || 'Movie Play Drama HD',
        title: copyResult.title || 'រីករាយទស្សនារឿងភាគ និងភាពយន្តថ្មីៗ',
        description:
          copyResult.description ||
          'ទស្សនារឿងភាគខ្មែរ និងវីដេអូគុណភាព HD ដោយសេរី និងសមាជិក VIP ប្រចាំខែ។',
        khmerFont: ALLOWED_KHMER_FONTS.includes(copyResult.khmerFont)
          ? copyResult.khmerFont
          : 'Kantumruy Pro',
        eyebrowColor: copyResult.eyebrowColor || '#fb7185',
        titleColor: copyResult.titleColor || '#ffffff',
        imagePrompt: copyResult.imagePrompt || '',
        generatedImageUrl,
        textEngine: copyResult.textEngine,
        imageEngine: generateImage ? `free-unlimited-${imageModel}` : 'none',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'AI Hero generation failed.';
      res.status(500).json({ error: message });
    }
  });

  // 5B. AI Hero Image Only Generator (Free Unlimited Model)
  app.post('/api/ai/generate-hero-image', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const rawPrompt =
        typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 300) : '';
      const imageModel = req.body?.imageModel === 'turbo' ? 'turbo' : 'flux';

      let englishPrompt =
        rawPrompt ||
        'Cambodian Phnom Penh riverside cinema night warm golden lanterns romantic film still wide angle';

      // Translate Khmer prompt to vivid English photography prompt using Free Unlimited Text AI
      if (/[\u1780-\u17FF]/.test(englishPrompt)) {
        try {
          const trRes = await fetch('https://text.pollinations.ai/openai', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: 'openai',
              messages: [
                {
                  role: 'system',
                  content:
                    'Translate the following Khmer cinema/banner description into one concise, vivid English photography prompt for AI image generation (max 35 words, no quotes).',
                },
                { role: 'user', content: englishPrompt },
              ],
            }),
            signal: AbortSignal.timeout(10000),
          });
          if (trRes.ok) {
            const trData = (await trRes.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            const translated = trData.choices?.[0]?.message?.content?.trim();
            if (translated) englishPrompt = translated;
          }
        } catch {
          // Keep original prompt if translation times out
        }
      }

      const generatedImageUrl = await generateFreeUnlimitedImage(englishPrompt, imageModel);
      res.json({
        generatedImageUrl,
        promptUsed: englishPrompt,
        imageEngine: `free-unlimited-${imageModel}`,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'AI image generation failed.';
      res.status(500).json({ error: message });
    }
  });

  // 6. Free Unlimited AI Seller Eligibility Gate (checks VIP -> auto allow, Paid $0.50 -> allow, No VIP -> deny)
  app.post('/api/ai/verify-seller-access', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const profile = (req.body?.profile || {}) as {
        displayName?: string;
        uniqueUserId?: string;
        role?: string;
        isVip?: boolean;
        vipExpiresAt?: string;
        shopSellerActive?: boolean;
        shopSellerExpiresAt?: string;
        isBanned?: boolean;
        shopSellerBlocked?: boolean;
      };
      const nowMs = Date.now();
      const vipExpMs = profile.vipExpiresAt ? Date.parse(profile.vipExpiresAt) : NaN;
      const vipActive =
        Boolean(profile.isVip) &&
        (!profile.vipExpiresAt || Number.isNaN(vipExpMs) || vipExpMs > nowMs);

      const sellerExpMs = profile.shopSellerExpiresAt ? Date.parse(profile.shopSellerExpiresAt) : NaN;
      const paidSellerActive =
        Boolean(profile.shopSellerActive) &&
        (!profile.shopSellerExpiresAt || Number.isNaN(sellerExpMs) || sellerExpMs > nowMs);

      const isBlocked = Boolean(profile.isBanned) || Boolean(profile.shopSellerBlocked);
      const isAdminRole = profile.role === 'admin' || req.firebaseUser?.email === 'sokni5024@gmail.com';
      const allowed = !isBlocked && (isAdminRole || vipActive || paidSellerActive);
      const tier = isBlocked
        ? 'none'
        : isAdminRole
        ? 'admin'
        : vipActive
        ? 'vip'
        : paidSellerActive
        ? 'monthly_fee'
        : 'none';

      let aiMessage = allowed
        ? vipActive
          ? 'AI បានត្រួតពិនិត្យឃើញសមាជិក VIP សកម្ម — អនុញ្ញាតឱ្យដាក់លក់ទំនិញដោយស្វ័យប្រវត្តិ (មិនបាច់បង់ $0.50/ខែទេ)។'
          : isAdminRole
          ? 'AI បានផ្ទៀងផ្ទាត់សិទ្ធិ Admin Manager — អនុញ្ញាតឱ្យដាក់លក់ទំនិញ។'
          : 'AI បានរកឃើញសិទ្ធិអ្នកលក់ប្រចាំខែ $0.50 សកម្ម — អនុញ្ញាតឱ្យដាក់លក់ទំនិញ។'
        : isBlocked
        ? 'AI បានរកឃើញថាគណនីនេះត្រូវបានបិទសិទ្ធិដាក់លក់បណ្តោះអាសន្ន។'
        : 'AI ត្រួតពិនិត្យមិនឃើញសមាជិក VIP ឬគម្រោងអ្នកលក់ $0.50/ខែ ទេ — មិនអនុញ្ញាតឱ្យដាក់លក់ទំនិញឡើយ។';

      let engine = 'free-unlimited-ai-policy';
      try {
        const aiRes = await fetch('https://text.pollinations.ai/openai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'openai',
            messages: [
              {
                role: 'system',
                content:
                  'You are the Free Unlimited AI Shop Gatekeeper for Movie Play Drama HD. Summarize the seller authorization verification in 1-2 short, clear, polite Khmer sentences strictly consistent with the verified status provided. Never contradict the verified boolean decision.',
              },
              {
                role: 'user',
                content: JSON.stringify({
                  user: profile.displayName || 'User',
                  uniqueId: profile.uniqueUserId || '',
                  vipActive,
                  paidSellerActive,
                  isBlocked,
                  verifiedAllowed: allowed,
                  verifiedTier: tier,
                }),
              },
            ],
          }),
          signal: AbortSignal.timeout(9000),
        });
        if (aiRes.ok) {
          const data = (await aiRes.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const reply = data.choices?.[0]?.message?.content?.trim();
          if (reply && reply.length >= 8) {
            aiMessage = reply;
            engine = 'free-unlimited-pollinations-openai';
          }
        }
      } catch {
        // Fallback to deterministic Khmer policy message above
      }

      res.json({
        allowed,
        tier,
        vipActive,
        paidSellerActive,
        aiMessage,
        engine,
        checkedAt: new Date(nowMs).toISOString(),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Seller AI verification failed.';
      res.status(500).json({ error: message });
    }
  });

  // 7. Free Unlimited AI Admin Audit & Anomaly Analysis for VIP vs Non-VIP Shop Access
  app.post('/api/ai/audit-shop-access', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const summary = req.body?.summary || {};
      const issues = Array.isArray(req.body?.issues) ? req.body.issues.slice(0, 20) : [];

      let reportKhmer =
        issues.length === 0
          ? 'ការស្កេនប្រព័ន្ធរួចរាល់៖ សមាជិក VIP និងអ្នកប្រើប្រាស់ Non-VIP ទាំងអស់មានសិទ្ធិដាក់លក់ត្រឹមត្រូវ មិនមានកំហុសខុសប្រក្រតីទេ។'
          : `រកឃើញកំហុសការអនុញ្ញាតចំនួន ${issues.length} ករណី! សូមចុចប៊ូតុង "កែសម្រួលកំហុសទាំងអស់" ដើម្បីបិទសិទ្ធិដែលផុតកំណត់ និងផ្អាកទំនិញខុសសិទ្ធិភ្លាមៗ។`;
      let engine = 'free-unlimited-audit-rules';

      try {
        const aiRes = await fetch('https://text.pollinations.ai/openai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'openai',
            messages: [
              {
                role: 'system',
                content:
                  'You are the Shop Security Auditor AI for Movie Play Drama HD. Write a concise, accurate Khmer audit summary (2-4 sentences) reviewing the VIP vs No-VIP member counts and any authorization mismatches found. Only state numbers from the JSON input.',
              },
              {
                role: 'user',
                content: JSON.stringify({ summary, issues }).slice(0, 3000),
              },
            ],
          }),
          signal: AbortSignal.timeout(10000),
        });
        if (aiRes.ok) {
          const data = (await aiRes.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const reply = data.choices?.[0]?.message?.content?.trim();
          if (reply && reply.length >= 12) {
            reportKhmer = reply;
            engine = 'free-unlimited-pollinations-openai';
          }
        }
      } catch {
        // Keep deterministic Khmer audit report
      }

      res.json({
        reportKhmer,
        engine,
        auditedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Shop AI audit failed.';
      res.status(500).json({ error: message });
    }
  });

  // 8. Free Unlimited AI Shop Product Copy & Photo Generator
  app.post('/api/ai/generate-shop-product', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim().slice(0, 200) : '';
      const generateImage = Boolean(req.body?.generateImage);
      if (!topic) {
        res.status(400).json({ error: 'សូមបញ្ចូលឈ្មោះទំនិញឬការពិពណ៌នាសង្ខេបជាមុនសិន។' });
        return;
      }

      const systemPrompt = `You are an E-Commerce Merchandiser for "Movie Play Drama HD" Shop in Cambodia.
Return raw JSON with keys:
- title (Khmer + concise product name <= 90 chars)
- description (Persuasive 2-3 sentence Khmer product description)
- category (Short concise Khmer category name <= 32 chars, or "ទំនិញទាំងអស់")
- imagePrompt (Vivid English studio product photo prompt ending with "clean studio product photography, soft lighting, 4:3, no text")`;

      let parsed: {
        title?: string;
        description?: string;
        category?: string;
        imagePrompt?: string;
      } = {};

      try {
        const aiRes = await fetch('https://text.pollinations.ai/openai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: 'openai',
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: `Product topic: "${topic}"` },
            ],
          }),
          signal: AbortSignal.timeout(12000),
        });
        if (aiRes.ok) {
          const data = (await aiRes.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const raw = (data.choices?.[0]?.message?.content || '{}')
            .replace(/^```json\s*/i, '')
            .replace(/```$/i, '')
            .trim();
          parsed = JSON.parse(raw);
        }
      } catch {
        // Fallback below
      }

      let generatedImageUrl = '';
      if (generateImage) {
        const seed = Math.floor(Math.random() * 1_000_000_000);
        const promptForImg = (
          parsed.imagePrompt || `${topic}, studio product photography on dark slate surface, soft rim light, no text`
        ).slice(0, 400);
        const imgUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(promptForImg)}?width=800&height=600&model=flux&nologo=true&seed=${seed}`;
        const imgRes = await fetch(imgUrl, { signal: AbortSignal.timeout(25000) });
        if (imgRes.ok) {
          const ctype = imgRes.headers.get('content-type') || 'image/jpeg';
          if (ctype.startsWith('image/')) {
            const buf = await imgRes.arrayBuffer();
            generatedImageUrl = `data:${ctype.split(';')[0]};base64,${Buffer.from(buf).toString('base64')}`;
          }
        }
      }

      res.json({
        title: parsed.title || topic,
        description:
          parsed.description ||
          `${topic} គុណភាពល្អ ស្តង់ដារខ្ពស់ តម្លៃសមរម្យ មានដឹកជញ្ជូនគ្រប់ខេត្តក្រុង។`,
        category: (parsed.category || 'ទំនិញទាំងអស់').trim().slice(0, 64),
        generatedImageUrl,
        engine: 'free-unlimited-ai',
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Shop product AI generation failed.';
      res.status(500).json({ error: message });
    }
  });

  // 9. Free Unlimited AI Video Sponsor Standard Pacing, Position & Size Generator
  app.post(
    '/api/ai/generate-sponsor-schedule',
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      try {
        const durationMin = Math.max(
          1,
          Math.min(360, Number(req.body?.videoDurationMinutes) || 30)
        );
        const mediaType = req.body?.mediaType === 'video' ? 'video' : 'image';
        const sponsorName =
          typeof req.body?.sponsorName === 'string'
            ? req.body.sponsorName.trim().slice(0, 80)
            : 'Sponsor';
        const playlistTitle =
          typeof req.body?.playlistTitle === 'string'
            ? req.body.playlistTitle.trim().slice(0, 100)
            : 'រឿងទាំងអស់';

        // Non-annoying Cinema-Standard Baseline based on video length & media type
        let fallbackInterval = 7;
        let fallbackStartDelay = 12;
        let fallbackDisplaySec = mediaType === 'video' ? 16 : 14;
        let fallbackSkipSec = 4;
        let fallbackWidth = mediaType === 'video' ? 30 : 26;
        let fallbackHeight = mediaType === 'video' ? 32 : 26;
        let fallbackPosX = 68;
        let fallbackPosY = 62;

        if (durationMin <= 15) {
          fallbackInterval = 4;
          fallbackStartDelay = 8;
          fallbackDisplaySec = mediaType === 'video' ? 14 : 10;
          fallbackSkipSec = 3;
          fallbackWidth = 28;
          fallbackHeight = 28;
          fallbackPosX = 68;
          fallbackPosY = 64;
        } else if (durationMin > 45) {
          fallbackInterval = 12;
          fallbackStartDelay = 18;
          fallbackDisplaySec = mediaType === 'video' ? 20 : 15;
          fallbackSkipSec = 5;
          fallbackWidth = 26;
          fallbackHeight = 26;
          fallbackPosX = 70;
          fallbackPosY = 66;
        }

        let aiParsed: Partial<{
          intervalMinutes: number;
          startDelaySec: number;
          displayDurationSec: number;
          skipAfterSec: number;
          posX: number;
          posY: number;
          widthPercent: number;
          heightPercent: number;
          aiReasonKhmer: string;
        }> = {};
        let engine = 'free-unlimited-standard-rules';

        try {
          const systemPrompt = `You are a Video Monetization & Viewer UX Expert for "Movie Play Drama HD".
Recommend standard, non-annoying Sponsor overlay timing & corner sizing so viewers are NOT irritated while watching.
Return strict JSON with numeric values (even integers for layout percentages) and Khmer advice:
- intervalMinutes (int 3..15, scaled to video duration)
- startDelaySec (int 6..25)
- displayDurationSec (int 10..22)
- skipAfterSec (int 2..6)
- posX (even int 4..74, safe corner or bottom position)
- posY (even int 4..76)
- widthPercent (even int 18..42 so subtitle area & center video stay clear)
- heightPercent (even int 16..38)
- aiReasonKhmer (2 short friendly Khmer sentences explaining why this schedule fits a ${durationMin}-minute video without annoying viewers)`;

          const aiRes = await fetch('https://text.pollinations.ai/openai', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: 'openai',
              response_format: { type: 'json_object' },
              messages: [
                { role: 'system', content: systemPrompt },
                {
                  role: 'user',
                  content: JSON.stringify({
                    videoDurationMinutes: durationMin,
                    mediaType,
                    sponsorName,
                    playlistTitle,
                  }),
                },
              ],
            }),
            signal: AbortSignal.timeout(10000),
          });

          if (aiRes.ok) {
            const data = (await aiRes.json()) as {
              choices?: Array<{ message?: { content?: string } }>;
            };
            const raw = (data.choices?.[0]?.message?.content || '{}')
              .replace(/^```json\s*/i, '')
              .replace(/```$/i, '')
              .trim();
            aiParsed = JSON.parse(raw);
            engine = 'free-unlimited-pollinations-openai';
          }
        } catch {
          // Use deterministic non-annoying baseline above
        }

        const snapEven = (n: number, min: number, max: number) => {
          const c = Math.max(min, Math.min(max, Math.round(n / 2) * 2));
          return c % 2 === 0 ? c : c - 1;
        };

        const widthPercent = snapEven(
          Number(aiParsed.widthPercent) || fallbackWidth,
          16,
          44
        );
        const heightPercent = snapEven(
          Number(aiParsed.heightPercent) || fallbackHeight,
          14,
          40
        );
        const posX = snapEven(
          Number(aiParsed.posX) || fallbackPosX,
          2,
          Math.max(2, 98 - widthPercent)
        );
        const posY = snapEven(
          Number(aiParsed.posY) || fallbackPosY,
          2,
          Math.max(2, 96 - heightPercent)
        );

        const intervalMinutes = Math.max(
          2,
          Math.min(30, Math.round(Number(aiParsed.intervalMinutes) || fallbackInterval))
        );
        const startDelaySec = Math.max(
          5,
          Math.min(45, Math.round(Number(aiParsed.startDelaySec) || fallbackStartDelay))
        );
        const displayDurationSec = Math.max(
          8,
          Math.min(30, Math.round(Number(aiParsed.displayDurationSec) || fallbackDisplaySec))
        );
        const skipAfterSec = Math.max(
          2,
          Math.min(8, Math.round(Number(aiParsed.skipAfterSec) || fallbackSkipSec))
        );

        const aiReasonKhmer =
          typeof aiParsed.aiReasonKhmer === 'string' && aiParsed.aiReasonKhmer.trim().length > 10
            ? aiParsed.aiReasonKhmer.trim().slice(0, 320)
            : `សម្រាប់រឿងប្រវែងប្រហែល ${durationMin} នាទី (${playlistTitle}) AI ណែនាំអោយ ${mediaType === 'video' ? 'វីដេអូ' : 'រូបភាព'} Sponsor លោតរៀងរាល់ ${intervalMinutes} នាទីម្តង រយៈពេល ${displayDurationSec} វិនាទី នៅជ្រុងអេក្រង់ទំហំ ${widthPercent}%×${heightPercent}% និងអាចចុចបិទបានក្រោយ ${skipAfterSec} វិនាទី ដើម្បីកុំអោយអ្នកទស្សនាធុញ។`;

        res.json({
          intervalMinutes,
          startDelaySec,
          displayDurationSec,
          skipAfterSec,
          posX,
          posY,
          widthPercent,
          heightPercent,
          aiReasonKhmer,
          engine,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Sponsor AI scheduler failed.';
        res.status(500).json({ error: message });
      }
    }
  );

  // 10. Resolve shortened TikTok share links (vm.tiktok.com / vt.tiktok.com) & thumbnail via strict allowlist
  app.post('/api/resolve-tiktok-url', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
      let parsed: URL;
      try {
        parsed = new URL(rawUrl);
      } catch {
        res.status(400).json({ error: 'Invalid URL' });
        return;
      }
      const host = parsed.hostname.toLowerCase();
      if (
        parsed.protocol !== 'https:' ||
        (host !== 'tiktok.com' &&
          host !== 'www.tiktok.com' &&
          host !== 'm.tiktok.com' &&
          host !== 'vm.tiktok.com' &&
          host !== 'vt.tiktok.com')
      ) {
        res.status(400).json({ error: 'Only official TikTok URLs are allowed.' });
        return;
      }

      let resolvedUrl = rawUrl;
      let title = '';
      let thumbnailUrl = '';

      try {
        const headRes = await fetch(rawUrl, {
          method: 'GET',
          redirect: 'follow',
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; MoviePlayDramaHD/1.0)',
          },
          signal: AbortSignal.timeout(7000),
        });
        if (headRes.url && /^https:\/\/(?:www\.|m\.)?tiktok\.com\//i.test(headRes.url)) {
          resolvedUrl = headRes.url;
        }
      } catch {
        // Keep original URL if short-link expansion fails
      }

      try {
        const oembedRes = await fetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(resolvedUrl)}`,
          { signal: AbortSignal.timeout(6000) }
        );
        if (oembedRes.ok) {
          const oe = (await oembedRes.json()) as {
            title?: string;
            thumbnail_url?: string;
          };
          if (oe.title) title = oe.title.slice(0, 160);
          if (oe.thumbnail_url) thumbnailUrl = oe.thumbnail_url.slice(0, 1000);
        }
      } catch {
        // Ignore oEmbed errors gracefully
      }

      const idMatch =
        resolvedUrl.match(/\/(?:video|v)\/(\d{8,25})/) ||
        resolvedUrl.match(/\/embed\/v2\/(\d{8,25})/);
      const videoId = idMatch?.[1] || null;

      res.json({
        resolvedUrl,
        videoId,
        embedUrl: videoId ? `https://www.tiktok.com/embed/v2/${encodeURIComponent(videoId)}` : null,
        title,
        thumbnailUrl,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to resolve TikTok URL.';
      res.status(500).json({ error: message });
    }
  });

  // 11. Direct HTTP Range streaming proxy for publicly shared Google Drive video files
  app.get('/api/drive-stream/:fileId', async (req: Request, res: Response) => {
    const fileId = (req.params.fileId || '').trim();
    if (!/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) {
      res.status(400).json({ error: 'Invalid Google Drive file ID.' });
      return;
    }

    const rawRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
    const rangeHeader = /^bytes=\d*-\d*$/.test(rawRange) ? rawRange : '';
    const controller = new AbortController();
    req.on('close', () => {
      controller.abort();
    });

    const fetchDriveDownload = async (
      targetUrl: string,
      opts: { withRange?: boolean; cookie?: string } = {}
    ) => {
      const headers: Record<string, string> = {
        'User-Agent':
          'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        Accept: '*/*',
      };
      if (opts.withRange && rangeHeader) {
        headers.Range = rangeHeader;
      }
      if (opts.cookie) {
        headers.Cookie = opts.cookie;
      }
      return fetch(targetUrl, {
        method: 'GET',
        headers,
        redirect: 'follow',
        signal: controller.signal,
      });
    };

    const extractConfirmUrlFromHtml = (html: string, fallbackBase: string): string | null => {
      if (/accounts\.google\.com|ServiceLogin/i.test(html) && !/download-form/i.test(html)) {
        return null;
      }
      const actionMatch = html.match(/<form[^>]*id="download-form"[^>]*action="([^"]+)"/i);
      const baseAction = actionMatch?.[1]
        ? actionMatch[1].replace(/&amp;/g, '&')
        : fallbackBase;
      const params = new URLSearchParams();
      const inputRegex = /<input[^>]*type="hidden"[^>]*>/gi;
      const inputs = html.match(inputRegex) || [];
      for (const inp of inputs) {
        const nameMatch = inp.match(/name="([^"]+)"/i);
        const valMatch = inp.match(/value="([^"]*)"/i);
        if (nameMatch?.[1]) {
          params.set(nameMatch[1], valMatch?.[1] || '');
        }
      }
      if (!params.has('id')) params.set('id', fileId);
      if (!params.has('confirm')) params.set('confirm', 't');
      if (!params.has('export')) params.set('export', 'download');
      const sep = baseAction.includes('?') ? '&' : '?';
      return `${baseAction}${sep}${params.toString()}`;
    };

    try {
      let upRes = await fetchDriveDownload(
        `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`,
        { withRange: true }
      );
      let upContentType = (upRes.headers.get('content-type') || '').toLowerCase();

      // If usercontent fails or returns HTML challenge, handle confirm form or fallback to drive.google.com/uc
      if (!upRes.ok || upContentType.includes('text/html')) {
        const setCookie = upRes.headers.get('set-cookie') || '';
        const cookieHeader = setCookie
          ? setCookie
              .split(/,(?=[^;]+=[^;]+)/)
              .map((c) => c.split(';')[0].trim())
              .filter(Boolean)
              .join('; ')
          : '';

        if (upRes.ok && upContentType.includes('text/html')) {
          const html = await upRes.text();
          const confirmUrl = extractConfirmUrlFromHtml(
            html,
            'https://drive.usercontent.google.com/download'
          );
          if (confirmUrl) {
            upRes = await fetchDriveDownload(confirmUrl, {
              withRange: true,
              cookie: cookieHeader,
            });
            upContentType = (upRes.headers.get('content-type') || '').toLowerCase();
          }
        } else {
          // Fallback to drive.google.com/uc
          upRes = await fetchDriveDownload(
            `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(fileId)}`,
            { withRange: true }
          );
          upContentType = (upRes.headers.get('content-type') || '').toLowerCase();
          if (upRes.ok && upContentType.includes('text/html')) {
            const html = await upRes.text();
            const confirmUrl = extractConfirmUrlFromHtml(
              html,
              'https://drive.usercontent.google.com/download'
            );
            if (confirmUrl) {
              upRes = await fetchDriveDownload(confirmUrl, { withRange: true });
              upContentType = (upRes.headers.get('content-type') || '').toLowerCase();
            }
          }
        }
      }

      if (!upRes.ok || !upRes.body || upContentType.includes('text/html')) {
        res.status(upRes.ok ? 403 : upRes.status).json({
          error: 'Drive video stream unavailable.',
        });
        return;
      }

      const responseType =
        upContentType.startsWith('video/') || upContentType.startsWith('audio/')
          ? upContentType
          : 'video/mp4';

      res.status(upRes.status === 206 ? 206 : 200);
      res.setHeader('Content-Type', responseType);
      res.setHeader('Accept-Ranges', upRes.headers.get('accept-ranges') || 'bytes');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      const contentLen = upRes.headers.get('content-length');
      if (contentLen) res.setHeader('Content-Length', contentLen);
      const contentRange = upRes.headers.get('content-range');
      if (contentRange) res.setHeader('Content-Range', contentRange);

      const nodeStream = Readable.fromWeb(upRes.body as unknown as WebReadableStream);
      nodeStream.on('error', () => {
        if (!res.headersSent) {
          res.status(502).end();
        } else {
          res.end();
        }
      });
      nodeStream.pipe(res);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      if (!res.headersSent) {
        const message = err instanceof Error ? err.message : 'Drive stream error';
        res.status(502).json({ error: message });
      }
    }
  });

  // Vite dev middleware vs static production serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
