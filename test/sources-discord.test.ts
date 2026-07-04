import { describe, expect, it } from "vitest";
import { collectDiscord } from "../src/sources/discord";
import { SourceError } from "../src/sources/types";
import { fetchRouter, jsonResponse } from "./helpers";

const channelInfo = { id: "111", guild_id: "999", name: "feedback" };

const messages = [
  {
    id: "5001",
    channel_id: "111",
    content: "The export feature corrupts my tables every single time.",
    author: { id: "u1", username: "sam", bot: false },
    timestamp: "2026-06-05T10:00:00.000Z",
  },
  {
    id: "5002",
    channel_id: "111",
    content: "",
    author: { id: "u2", username: "empty", bot: false },
    timestamp: "2026-06-05T10:01:00.000Z",
  },
  {
    id: "5003",
    channel_id: "111",
    content: "beep boop",
    author: { id: "b1", username: "helperbot", bot: true },
    timestamp: "2026-06-05T10:02:00.000Z",
  },
];

describe("collectDiscord", () => {
  it("requires DISCORD_BOT_TOKEN", async () => {
    await expect(
      collectDiscord(
        { channels: ["111"], limit: 10 },
        { topic: "x", env: {}, politeDelayMs: 0 },
      ),
    ).rejects.toThrow(/DISCORD_BOT_TOKEN/);
  });

  it("maps messages, skips bots and empty content, links via guild id", async () => {
    const { fetchImpl, requests } = fetchRouter([
      ["/channels/111/messages", () => jsonResponse(messages)],
      ["/channels/111", () => jsonResponse(channelInfo)],
    ]);
    const docs = await collectDiscord(
      { channels: ["111"], limit: 10 },
      {
        topic: "x",
        fetchImpl,
        politeDelayMs: 0,
        env: { DISCORD_BOT_TOKEN: "token" },
      },
    );

    expect(docs).toHaveLength(1);
    const doc = docs[0];
    expect(doc?.id).toBe("discord:5001");
    expect(doc?.url).toBe("https://discord.com/channels/999/111/5001");
    expect(doc?.body).toContain("export feature corrupts");
    expect(doc?.author).toBe("sam");
    const headers = requests[0]?.init?.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bot token");
  });

  it("explains bot access on 403", async () => {
    const { fetchImpl } = fetchRouter([
      ["/channels/111", () => jsonResponse({ message: "Missing Access" }, 403)],
    ]);
    await expect(
      collectDiscord(
        { channels: ["111"], limit: 10 },
        {
          topic: "x",
          fetchImpl,
          politeDelayMs: 0,
          env: { DISCORD_BOT_TOKEN: "token" },
        },
      ),
    ).rejects.toThrow(/invite|access|permission/i);
  });

  it("throws a SourceError when the shape changed", async () => {
    const { fetchImpl } = fetchRouter([
      ["/channels/111/messages", () => jsonResponse({ odd: true })],
      ["/channels/111", () => jsonResponse(channelInfo)],
    ]);
    await expect(
      collectDiscord(
        { channels: ["111"], limit: 10 },
        {
          topic: "x",
          fetchImpl,
          politeDelayMs: 0,
          env: { DISCORD_BOT_TOKEN: "token" },
        },
      ),
    ).rejects.toThrow(SourceError);
  });
});
