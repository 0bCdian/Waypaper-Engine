import type {
  ActivePlaylistInstance,
  CreatePlaylistRequest,
  Playlist,
  StartPlaylistRequest,
  UpdatePlaylistRequest,
} from "../daemon-go-types";
import type { HttpTransport } from "./httpTransport";

export class PlaylistsClient {
  constructor(private readonly t: HttpTransport) {}

  async getPlaylists(): Promise<Playlist[]> {
    return this.t.request<Playlist[]>("GET", "/playlists");
  }

  async getPlaylist(id: number): Promise<Playlist> {
    return this.t.request<Playlist>("GET", `/playlists/${id}`);
  }

  async createPlaylist(playlist: CreatePlaylistRequest): Promise<Playlist> {
    return this.t.request<Playlist>("POST", "/playlists", playlist);
  }

  async updatePlaylist(id: number, update: UpdatePlaylistRequest): Promise<Playlist> {
    return this.t.request<Playlist>("PATCH", `/playlists/${id}`, update);
  }

  async deletePlaylist(id: number): Promise<void> {
    await this.t.request("DELETE", `/playlists/${id}`);
  }

  async startPlaylist(id: number, monitors: string[], extend: boolean): Promise<void> {
    const body: StartPlaylistRequest = { monitors, extend };
    await this.t.request("POST", `/playlists/${id}/start`, body);
  }

  async stopPlaylist(id: number): Promise<void> {
    await this.t.request("POST", `/playlists/${id}/stop`);
  }

  async pausePlaylist(id: number): Promise<void> {
    await this.t.request("POST", `/playlists/${id}/pause`);
  }

  async resumePlaylist(id: number): Promise<void> {
    await this.t.request("POST", `/playlists/${id}/resume`);
  }

  async nextPlaylistImage(id: number): Promise<void> {
    await this.t.request("POST", `/playlists/${id}/next`);
  }

  async jumpToPlaylistImage(id: number, imageId: number): Promise<void> {
    await this.t.request("POST", `/playlists/${id}/jump`, { image_id: imageId });
  }

  async previousPlaylistImage(id: number): Promise<void> {
    await this.t.request("POST", `/playlists/${id}/previous`);
  }

  async getActivePlaylists(): Promise<ActivePlaylistInstance[]> {
    return this.t.request<ActivePlaylistInstance[]>("GET", "/playlists/active");
  }
}
