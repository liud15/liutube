export type DownloadFormat = 'mp3' | 'mp4';

export interface DownloadResult {
  title: string;
  dl_url: string;
  format: DownloadFormat;
  filename?: string;
}

export interface Mp3ApiResponse {
  status: boolean;
  creator: string;
  data: {
    title: string;
    dl_url: string;
    format: string;
  };
  message?: string;
}

export interface Mp4ApiResponse {
  status: boolean;
  creator: string;
  res: {
    url: string;
    title: string;
  };
  message?: string;
}
