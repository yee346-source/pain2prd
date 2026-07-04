import { z } from "zod";
import type { DiscordSourceConfig } from "../config";
import type { RawDoc } from "../types";
import {
  type CollectContext,
  politePause,
  SourceError,
  shapeError,
  USER_AGENT,
} from "./types";

const API = "https://discord.com/api/v10";

const channelSchema = z.object({
  id: z.string(),
  guild_id: z.string().nullish(),
  name: z.string().nullish(),
});

const messageSchema = z.object({
  id: z.string(),
  content: z.string(),
  author: z.object({
    id: z.string(),
    username: z.string(),
    bot: z.boolean().nullish(),
  }),
  timestamp: z.string(),
});

const messagesSchema = z.array(messageSchema);

const SETUP_HINT =
  "Create a bot at https://discord.com/developers/applications, invite it to your server, grant it View Channel and Read Message History permissions, and set DISCORD_BOT_TOKEN in .env.";

function accessError(status: number, channelId: string): SourceError {
  if (status === 401) {
    return new SourceError(
      "discord",
      `Discord rejected the bot token (401). ${SETUP_HINT}`,
    );
  }
  return new SourceError(
    "discord",
    `Discord returned ${status} for channel ${channelId}: the bot cannot access it. ` +
      `Invite the bot to that server and grant View Channel and Read Message History permissions.`,
  );
}

/** Read recent messages from Discord channels via the REST API using a bot token. */
export async function collectDiscord(
  config: DiscordSourceConfig,
  context: CollectContext,
): Promise<RawDoc[]> {
  const env = context.env ?? process.env;
  const token = env.DISCORD_BOT_TOKEN;
  if (!token) {
    throw new SourceError(
      "discord",
      `DISCORD_BOT_TOKEN is not set. ${SETUP_HINT}`,
    );
  }
  const fetchImpl = context.fetchImpl ?? fetch;
  const delay = context.politeDelayMs ?? 300;
  const headers = { authorization: `Bot ${token}`, "user-agent": USER_AGENT };

  const docs: RawDoc[] = [];

  for (const channelId of config.channels) {
    const infoResponse = await fetchImpl(`${API}/channels/${channelId}`, {
      headers,
    });
    if (!infoResponse.ok) {
      throw accessError(infoResponse.status, channelId);
    }
    const info = channelSchema.safeParse(await infoResponse.json());
    if (!info.success) {
      throw shapeError(
        "discord",
        info.error.issues[0]?.message ?? "invalid channel shape",
      );
    }
    const guildId = info.data.guild_id ?? "@me";

    let before: string | undefined;
    let collectedForChannel = 0;
    while (collectedForChannel < config.limit) {
      await politePause(delay);
      const batchSize = Math.min(100, config.limit - collectedForChannel);
      const url = new URL(`${API}/channels/${channelId}/messages`);
      url.searchParams.set("limit", String(batchSize));
      if (before) {
        url.searchParams.set("before", before);
      }

      const response = await fetchImpl(url, { headers });
      if (!response.ok) {
        throw accessError(response.status, channelId);
      }
      const parsed = messagesSchema.safeParse(await response.json());
      if (!parsed.success) {
        throw shapeError(
          "discord",
          parsed.error.issues[0]?.message ?? "invalid messages shape",
        );
      }
      if (parsed.data.length === 0) {
        break;
      }

      for (const message of parsed.data) {
        if (message.author.bot || !message.content.trim()) {
          continue;
        }
        docs.push({
          id: `discord:${message.id}`,
          source: "discord",
          url: `https://discord.com/channels/${guildId}/${channelId}/${message.id}`,
          body: message.content.trim(),
          author: message.author.username,
          createdAt: message.timestamp,
        });
      }
      collectedForChannel += parsed.data.length;
      before = parsed.data.at(-1)?.id;
      if (parsed.data.length < batchSize) {
        break;
      }
    }
  }
  return docs;
}
