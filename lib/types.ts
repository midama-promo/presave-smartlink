export type DspName = 'Spotify'|'Apple Music'|'YouTube Music'|'Deezer'|'Audiomack';
export type Release = {
 id:string; slug:string; track_name:string; artist_name:string; distributor_name:string;
 identifier_type:'ISRC'|'UPC'; identifier:string; artwork_url:string|null;
 release_date:string|null; status:'presave'|'smartlink'; created_at:string;
 dsp_links:Partial<Record<DspName,string>>; presave_links:Partial<Record<DspName,string>>;
 dsp_status:Partial<Record<DspName,'pending'|'available'|'unavailable'>>;
};
