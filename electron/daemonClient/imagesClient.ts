import type {
  CancelImportResponse,
  ClearHistoryResponse,
  DeleteImagesRequest,
  DeleteImagesResponse,
  Image,
  ImageHistoryEntry,
  ImageQueryParams,
  ImportImagesRequest,
  ImportImagesResponse,
  ImportWebWallpaperRequest,
  PaginatedResponse,
  TagsResponse,
  UpdateImageRequest,
} from "../daemon-go-types";
import type { HttpTransport } from "./httpTransport";

export class ImagesClient {
  constructor(private readonly t: HttpTransport) {}

  async getImages(params?: ImageQueryParams): Promise<PaginatedResponse<Image>> {
    const query = new URLSearchParams();
    if (params?.page) query.set("page", String(params.page));
    if (params?.per_page) query.set("per_page", String(params.per_page));
    if (params?.sort_by) query.set("sort_by", params.sort_by);
    if (params?.sort_order) query.set("sort_order", params.sort_order);
    if (params?.media_type) query.set("media_type", params.media_type);
    if (params?.search) query.set("search", params.search);
    if (params?.tags) query.set("tags", params.tags);
    if (params?.colors) query.set("colors", params.colors);
    if (params?.colors_near) query.set("colors_near", params.colors_near);
    if (params?.hue_group !== undefined) query.set("hue_group", String(params.hue_group));
    if (params?.palette_similar_to !== undefined) {
      query.set("palette_similar_to", String(params.palette_similar_to));
    }
    if (params?.palette_max_delta_e !== undefined) {
      query.set("palette_max_delta_e", String(params.palette_max_delta_e));
    }
    if (params?.folder_id !== undefined) query.set("folder_id", String(params.folder_id));
    const qs = query.toString();
    const path = qs ? `/images?${qs}` : "/images";
    return this.t.request<PaginatedResponse<Image>>("GET", path);
  }

  async getImage(id: number): Promise<Image> {
    return this.t.request<Image>("GET", `/images/${id}`);
  }

  async ensureBrowserPreview(id: number, force?: boolean): Promise<Image> {
    const q = force ? "?force=1" : "";
    return this.t.request<Image>("POST", `/images/${id}/ensure-browser-preview${q}`);
  }

  async importImages(paths: string[], folderID?: number | null): Promise<ImportImagesResponse> {
    const body: ImportImagesRequest = { paths };
    if (folderID !== undefined && folderID !== null) {
      body.folder_id = folderID;
    }
    return this.t.request<ImportImagesResponse>("POST", "/images", body);
  }

  async importWebWallpaper(path: string, folderID?: number | null): Promise<Image> {
    const body: ImportWebWallpaperRequest = { path };
    if (folderID !== undefined && folderID !== null) {
      body.folder_id = folderID;
    }
    return this.t.request<Image>("POST", "/images/import-web", body);
  }

  async cancelImport(batchID: string): Promise<CancelImportResponse> {
    return this.t.request<CancelImportResponse>("POST", "/images/cancel-import", {
      batch_id: batchID,
    });
  }

  async deleteImages(ids: number[]): Promise<DeleteImagesResponse> {
    const body: DeleteImagesRequest = { ids };
    return this.t.request<DeleteImagesResponse>("DELETE", "/images", body);
  }

  async updateImage(id: number, update: UpdateImageRequest): Promise<Image> {
    return this.t.request<Image>("PATCH", `/images/${id}`, update);
  }

  async getImageTags(): Promise<TagsResponse> {
    return this.t.request<TagsResponse>("GET", "/images/tags");
  }

  async getImageHistory(limit?: number, monitor?: string): Promise<ImageHistoryEntry[]> {
    const query = new URLSearchParams();
    if (limit) query.set("limit", String(limit));
    if (monitor) query.set("monitor", monitor);
    const qs = query.toString();
    const path = qs ? `/images/history?${qs}` : "/images/history";
    return this.t.request<ImageHistoryEntry[]>("GET", path);
  }

  async clearImageHistory(): Promise<ClearHistoryResponse> {
    return this.t.request<ClearHistoryResponse>("DELETE", "/images/history");
  }
}
