/** Every row id has this shape: Prisma's `@default(cuid())` and newId() (ids.server.ts). */
export const ID_PATTERN = /^c[a-z0-9]{24}$/;
