import { z } from "zod";
import { makeImageFromUrl } from "@genroot/builder/engine/image";
import { convertToStandardSkin } from "./minecraftSkinConverter";

// Skins are looked up by username with PlayerDB (https://playerdb.co), then
// downloaded from Mojang's texture server. Both allow cross-origin browser
// requests; Mojang's own profile API does not.

// PlayerDB returns many more fields; only the skin texture URL is needed.
export const playerSchema = z.object({
  data: z.object({
    player: z.object({
      skin_texture: z.url(),
    }),
  }),
});

const errorSchema = z.object({
  code: z.string(),
});

// PlayerDB sends this code, with a 400 status, when no player has the username.
const userNotFoundCode = "minecraft.invalid_username";

export class MinecraftUserNotFoundError extends Error {
  constructor(username: string) {
    super(`No Minecraft user found with the username "${username}"`);
    this.name = "MinecraftUserNotFoundError";
  }
}

export async function fetchSkinTextureUrl(username: string): Promise<string> {
  const apiUrl = `https://playerdb.co/api/player/minecraft/${encodeURIComponent(username)}`;

  // PlayerDB responses allow browsers to cache them for a month. Revalidating
  // stops a browser from holding on to an old skin for that long.
  const response = await fetch(apiUrl, { cache: "no-cache" });

  if (!response.ok) {
    // The body may not be JSON when the service itself is failing.
    const body: unknown = await response.json().catch(() => null);
    const error = errorSchema.safeParse(body);
    if (error.success && error.data.code === userNotFoundCode) {
      throw new MinecraftUserNotFoundError(username);
    }
    throw new Error(`${response.status} ${response.statusText}`);
  }

  return playerSchema.parse(await response.json()).data.player.skin_texture;
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Could not read the skin image"));
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function fetchSkinImage(
  username: string
): Promise<HTMLImageElement> {
  const textureUrl = await fetchSkinTextureUrl(username);

  const response = await fetch(textureUrl);

  if (!response.ok) {
    throw new Error(`${response.status} ${response.statusText}`);
  }

  // Loading the image from a data URL rather than the remote URL keeps the
  // canvases it is drawn to readable.
  const image = await makeImageFromUrl(
    await readAsDataUrl(await response.blob())
  );

  return convertToStandardSkin(image);
}
