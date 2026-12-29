import { GoogleGenAI } from '@google/genai';
import type { FetchedAudienceReport } from './socialFetchers.ts';

function getAiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Check Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export interface GeminiInsightsInput {
  report?: Pick<
    FetchedAudienceReport,
    | 'platform'
    | 'handle'
    | 'displayName'
    | 'bio'
    | 'followers'
    | 'following'
    | 'postsCount'
    | 'engagementRate'
    | 'avgInteractions'
    | 'replyRatio'
    | 'bestPostingHourLabel'
    | 'recentPosts'
  >;
  accountLink?: string;
  platformHint?: string;
  preferences: {
    targetDailyFollowers: number;
    niches: string[];
    tone: string;
    dailyMinutes: number;
  };
}

export interface GeminiInsightsOutput {
  summary: string;
  insights: Array<{
    title: string;
    detail: string;
    expectedImpact: string;
    priority: 'high' | 'medium' | 'steady';
  }>;
  contentIdeas: Array<{
    format: string;
    hook: string;
    whyItWorks: string;
  }>;
  replyTemplates: string[];
  generatedAt: string;
}

export async function generateGeminiAudienceInsights(
  input: GeminiInsightsInput,
): Promise<GeminiInsightsOutput> {
  const ai = getAiClient();
  const { report, accountLink, platformHint, preferences } = input;

  const topItems = report?.recentPosts
    ? [...report.recentPosts]
        .sort((a, b) => b.totalInteractions - a.totalInteractions)
        .slice(0, 6)
        .map((p) => `- "${p.text.slice(0, 140)}" (${p.likes} likes, ${p.reposts} shares, ${p.replies} comments)`)
        .join('\n')
    : 'No post metrics supplied.';

  const contextBlock = report
    ? [
        `Platform: ${report.platform}`,
        `Account: @${report.handle} (${report.displayName})`,
        `Bio: ${report.bio || 'Not provided'}`,
        `Real followers: ${report.followers}`,
        `Following: ${report.following}`,
        `Total posts: ${report.postsCount}`,
        `Sample engagement rate: ${report.engagementRate}%`,
        `Average interactions per post: ${report.avgInteractions}`,
        `Comment share: ${Math.round(report.replyRatio * 100)}%`,
        `Peak UTC window: ${report.bestPostingHourLabel}`,
        `Top recent posts:\n${topItems}`,
      ].join('\n')
    : [
        `Platform: ${platformHint || 'Social platform'}`,
        `Account link: ${accountLink || 'Not specified'}`,
        `Note: Direct public API metrics are not available for this link. Provide an organic growth strategy grounded in the user's preferences without inventing follower counts.`,
      ].join('\n');

  const prompt = [
    'Analyze this social account context and user growth preferences to build an honest, actionable organic audience growth strategy.',
    '',
    'Account context:',
    contextBlock,
    '',
    'User preferences:',
    `- Daily organic follower goal: +${preferences.targetDailyFollowers}/day`,
    `- Focus niches: ${preferences.niches.length > 0 ? preferences.niches.join(', ') : 'general creator'}`,
    `- Preferred tone: ${preferences.tone}`,
    `- Daily time budget: ${preferences.dailyMinutes} minutes`,
    '',
    'Rules:',
    '- Recommend only authentic human engagement, content improvements, and replies (never bots, follow-for-follow schemes, or fake engagement).',
    '- Be concrete and grounded in the actual numbers provided. Never fabricate statistics or claim guaranteed follower counts.',
    '- Keep every field concise and scannable.',
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an experienced organic audience growth strategist. Return clear, practical, metric-grounded JSON advice with zero hype or fluff.',
    input: prompt,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: 'Crisp 2-sentence strategic diagnosis.' },
          insights: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                detail: { type: 'string' },
                expectedImpact: { type: 'string' },
                priority: { type: 'string', enum: ['high', 'medium', 'steady'] },
              },
              required: ['title', 'detail', 'expectedImpact', 'priority'],
            },
          },
          contentIdeas: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                format: { type: 'string' },
                hook: { type: 'string' },
                whyItWorks: { type: 'string' },
              },
              required: ['format', 'hook', 'whyItWorks'],
            },
          },
          replyTemplates: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['summary', 'insights', 'contentIdeas', 'replyTemplates'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  let parsed: Omit<GeminiInsightsOutput, 'generatedAt'>;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned an invalid response format. Please retry.');
  }

  return {
    summary: String(parsed.summary || '').slice(0, 600),
    insights: Array.isArray(parsed.insights) ? parsed.insights.slice(0, 5) : [],
    contentIdeas: Array.isArray(parsed.contentIdeas) ? parsed.contentIdeas.slice(0, 4) : [],
    replyTemplates: Array.isArray(parsed.replyTemplates)
      ? parsed.replyTemplates.map((t) => String(t).slice(0, 280)).slice(0, 3)
      : [],
    generatedAt: new Date().toISOString(),
  };
}

export interface GeminiReplyDraftOutput {
  reply: string;
  followUpQuestion: string;
}

export async function draftGeminiFollowerReply(params: {
  platform: string;
  handle: string;
  displayName: string;
  bio: string;
  tone: string;
  niches: string[];
}): Promise<GeminiReplyDraftOutput> {
  const ai = getAiClient();
  const prompt = [
    `Draft one concise, genuine comment or conversation opener to engage with a real ${params.platform} user.`,
    `Target account: ${params.displayName} (@${params.handle})`,
    `Bio/context: ${params.bio || 'Not provided'}`,
    `My preferred tone: ${params.tone}`,
    `My focus topics: ${params.niches.join(', ') || 'creator & tech'}`,
    'Keep it natural, under 220 characters, free of spammy clichés or sales pitches.',
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'Write warm, concise, human-sounding social media replies. Return strict JSON matching the requested schema.',
    input: prompt,
    store: false,
    generation_config: { thinking_level: 'minimal' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reply: { type: 'string', description: 'Short natural conversation opener under 220 chars.' },
          followUpQuestion: { type: 'string', description: 'Optional open-ended follow-up question.' },
        },
        required: ['reply', 'followUpQuestion'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini returned an empty reply draft.');
  }

  let parsed: GeminiReplyDraftOutput;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Gemini returned an invalid draft format.');
  }

  return {
    reply: String(parsed.reply || '').slice(0, 280),
    followUpQuestion: String(parsed.followUpQuestion || '').slice(0, 200),
  };
}
