import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MinecraftUserNotFoundError,
  fetchSkinTextureUrl,
  playerSchema,
} from "./minecraftSkin";

const textureUrl = "https://textures.minecraft.net/texture/abc123";

describe("playerSchema", () => {
  it("accepts a player with a skin texture and keeps only the texture URL", () => {
    const parsed = playerSchema.parse({
      code: "player.found",
      data: { player: { username: "Notch", skin_texture: textureUrl } },
      success: true,
    });
    expect(parsed).toEqual<typeof parsed>({
      data: { player: { skin_texture: textureUrl } },
    });
  });

  it("rejects a skin texture that is missing or not a URL", () => {
    const parsePlayer = (player: unknown) =>
      playerSchema.safeParse({ data: { player } }).success;
    expect(parsePlayer({})).toBe(false);
    expect(parsePlayer({ skin_texture: null })).toBe(false);
    expect(parsePlayer({ skin_texture: 12 })).toBe(false);
    expect(parsePlayer({ skin_texture: "" })).toBe(false);
  });

  it("rejects a response with no player", () => {
    expect(playerSchema.safeParse({ data: {} }).success).toBe(false);
    expect(playerSchema.safeParse({}).success).toBe(false);
    expect(playerSchema.safeParse(null).success).toBe(false);
  });
});

describe("fetchSkinTextureUrl", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const stubFetch = (response: Response) => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it("returns the skin texture URL for the username", async () => {
    const fetchMock = stubFetch(
      Response.json({ data: { player: { skin_texture: textureUrl } } })
    );
    expect(await fetchSkinTextureUrl("Notch")).toBe(textureUrl);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://playerdb.co/api/player/minecraft/Notch"
    );
  });

  it("escapes the username in the request URL", async () => {
    const fetchMock = stubFetch(
      Response.json({ data: { player: { skin_texture: textureUrl } } })
    );
    await fetchSkinTextureUrl("a/b?c");
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://playerdb.co/api/player/minecraft/a%2Fb%3Fc"
    );
  });

  it("reports an unknown username as user not found", async () => {
    stubFetch(
      Response.json({ code: "minecraft.invalid_username" }, { status: 400 })
    );
    await expect(fetchSkinTextureUrl("nobody")).rejects.toBeInstanceOf(
      MinecraftUserNotFoundError
    );
  });

  it("does not report other failures as user not found", async () => {
    const failures = [
      Response.json({ code: "minecraft.api_failure" }, { status: 500 }),
      new Response("<html>Bad gateway</html>", { status: 502 }),
      Response.json({ error: "Too Many Requests" }, { status: 429 }),
    ];
    for (const failure of failures) {
      stubFetch(failure);
      await expect(fetchSkinTextureUrl("Notch")).rejects.not.toBeInstanceOf(
        MinecraftUserNotFoundError
      );
    }
  });
});
