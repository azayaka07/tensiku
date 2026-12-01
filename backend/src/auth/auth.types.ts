export interface AuthenticatedUser {
  id: string;
  email: string;
}

export interface JwtPayload {
  sub: string;
  typ: 'access' | 'refresh';
  email: string;
  rememberSession?: boolean;
}
