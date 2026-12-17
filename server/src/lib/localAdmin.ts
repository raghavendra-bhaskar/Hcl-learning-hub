export interface LocalAdminCreateData {
  email: string;
  name: string;
  role: 'ADMIN';
  isLocalUser: true;
  passwordHash: string;
}

export interface LocalAdminBootstrapDependencies {
  findUser(email: string): Promise<unknown>;
  createUser(data: LocalAdminCreateData): Promise<unknown>;
  hashPassword(password: string): Promise<string>;
}

export async function ensureLocalAdmin(
  enabled: boolean,
  username: string,
  password: string,
  dependencies: LocalAdminBootstrapDependencies,
): Promise<'disabled' | 'existing' | 'created'> {
  if (!enabled) return 'disabled';

  const email = username.trim().toLowerCase() || 'admin@local';
  if (await dependencies.findUser(email)) return 'existing';

  const passwordHash = await dependencies.hashPassword(password);
  try {
    await dependencies.createUser({
      email,
      name: 'Administrator',
      role: 'ADMIN',
      isLocalUser: true,
      passwordHash,
    });
    return 'created';
  } catch (error) {
    if (
      typeof error === 'object'
      && error !== null
      && 'code' in error
      && error.code === 'P2002'
      && await dependencies.findUser(email)
    ) {
      return 'existing';
    }
    throw error;
  }
}
