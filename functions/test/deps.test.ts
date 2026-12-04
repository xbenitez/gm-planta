import { describe, expect, it } from 'vitest';
import { tbAuthFrom } from '../src/config/deps';

describe('tbAuthFrom (credencial de ThingsBoard desde el entorno del servidor)', () => {
  it('usa la API key cuando existe', () => {
    expect(tbAuthFrom('k-123', {})).toEqual({ kind: 'apiKey', apiKey: 'k-123' });
  });
  it('trata PENDIENTE o vacío como no configurado', () => {
    expect(tbAuthFrom('PENDIENTE', {})).toEqual({ kind: 'none' });
    expect(tbAuthFrom(undefined, {})).toEqual({ kind: 'none' });
  });
  it('recurre a JWT solo si hay usuario y contraseña', () => {
    expect(tbAuthFrom(undefined, { THINGSBOARD_USERNAME: 'u', THINGSBOARD_PASSWORD: 'p' })).toEqual({ kind: 'jwt', username: 'u', password: 'p' });
    expect(tbAuthFrom(undefined, { THINGSBOARD_USERNAME: 'u' })).toEqual({ kind: 'none' });
  });
});
