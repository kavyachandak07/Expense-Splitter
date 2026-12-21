/**
 * The shapes the backend sends back. Each one mirrors a Pydantic model in backend/app/schemas.py,
 * so if a field is renamed there, it must be renamed here too.
 */

export interface User {
  id: number;
  name: string;
  email: string;
}

export interface Token {
  access_token: string;
  token_type: string;
}
