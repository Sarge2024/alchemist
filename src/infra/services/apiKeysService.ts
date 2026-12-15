import { getAuthHeaders } from '../../lib/authHeaders';

export const API_KEY_SCOPES = ['recipes:read', 'ingredients:read', 'products:read', 'products:write'] as const;
export const DEFAULT_API_KEY_SCOPES = ['recipes:read', 'ingredients:read', 'products:read'];

export interface ApiKey {
  id: string;
  /** Só vem na resposta de criação: o servidor guarda apenas o hash. */
  key?: string;
  keyPrefix: string;
  scopes: string[];
  name: string;
  createdAt: string;
  lastUsedAt?: string | null;
  isActive: boolean;
}


export const apiKeysService = {
  async getAllKeys(): Promise<ApiKey[]> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/admin/api-keys', { headers });
      if (!response.ok) {
        throw new Error('Falha ao buscar as chaves de API');
      }
      const resData = await response.json();
      return resData.data || [];
    } catch (error) {
      console.error('Erro no apiKeysService.getAllKeys:', error);
      throw error;
    }
  },

  async createKey(name: string, scopes: string[]): Promise<ApiKey> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/admin/api-keys', {
        method: 'POST',
        headers,
        body: JSON.stringify({ name, scopes })
      });
      if (!response.ok) {
        throw new Error('Falha ao gerar nova chave de API');
      }
      const resData = await response.json();
      return resData.data;
    } catch (error) {
      console.error('Erro no apiKeysService.createKey:', error);
      throw error;
    }
  },

  async revokeKey(id: string): Promise<void> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`/api/admin/api-keys/${id}`, {
        method: 'DELETE',
        headers
      });
      if (!response.ok) {
        throw new Error('Falha ao revogar chave de API');
      }
    } catch (error) {
      console.error('Erro no apiKeysService.revokeKey:', error);
      throw error;
    }
  }
};
