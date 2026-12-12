import { z } from 'zod';
import { parseRequest } from '@/lib/request';
import { badRequest, json, unauthorized } from '@/lib/response';
import type { Auth } from '@/lib/types';
import { getUserByUsername, updateUser } from '@/queries/prisma';

export async function GET(request: Request) {
  const { auth, error } = await parseRequest(request);

  if (error) {
    return error();
  }

  return json(auth as Auth);
}

const profileSchema = z.object({
  username: z.string().trim().min(1).max(255).optional(),
  displayName: z.string().trim().max(255).nullable().optional(),
  logoUrl: z.string().max(2183).nullable().optional(),
});

/** The signed-in user can change their own name and photo. Role stays with the organization. */
export async function POST(request: Request) {
  const { auth, body, error } = await parseRequest(request, profileSchema);
  if (error) return error();
  if (!auth?.user?.id) return unauthorized();

  const data: { username?: string; displayName?: string | null; logoUrl?: string | null } = {};

  if (body.username) {
    const username = body.username.toLowerCase();
    if (username !== auth.user.username) {
      const existing = await getUserByUsername(username);
      if (existing && existing.id !== auth.user.id) {
        return badRequest({ message: 'That username is taken.' });
      }
      data.username = username;
    }
  }

  if (body.displayName !== undefined) {
    data.displayName = body.displayName ? body.displayName : null;
  }

  if (body.logoUrl !== undefined) {
    data.logoUrl = body.logoUrl || null;
  }

  if (!Object.keys(data).length) {
    return json({
      id: auth.user.id,
      username: auth.user.username,
      displayName: auth.user.displayName ?? null,
      logoUrl: auth.user.logoUrl ?? null,
      role: auth.user.role,
    });
  }

  return json(await updateUser(auth.user.id, data));
}
