export type DspName = 'Spotify'|'YouTube Music'|'Deezer'|'Audiomack';
export type DspStatus = 'pending'|'available'|'unavailable';
export type Release = {
 id:string; slug:string; track_name:string; artist_name:string; distributor_name:string;
 identifier_type:'ISRC'|'UPC'; identifier:string; isrc?:string|null; upc?:string|null; artwork_url:string|null;
 release_date:string|null; status:'presave'|'smartlink'; created_at:string;
 last_checked_at?:string|null;
 dsp_links:Partial<Record<DspName,string>>; presave_links:Partial<Record<DspName,string>>;
 dsp_status:Partial<Record<DspName,DspStatus>>;
};
