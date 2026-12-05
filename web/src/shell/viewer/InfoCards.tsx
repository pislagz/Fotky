import type { AssetDetailResponse } from "../../api";
import MiniMap from "../map/MiniMap";
import { PlaceNamesHint } from "./PlaceNamesHint";
import {
  exifStrip,
  formatCameraLine,
  formatCoordinates,
  formatFileSize,
  formatFormatBadge,
  formatInfoDateLine,
  formatLocationLine,
  formatMegapixelLine,
  formatPlaceName,
} from "./viewerInfo";

// The Info content shared by the iPhone sheet and the desktop side panel (#548,
// #554): rounded dark cards like iOS Photos. A card or row renders only when
// the library has data for it. There is no caption, Adjust or keyword editing:
// this app never writes.
export function InfoCards({ detail }: { detail: AssetDetailResponse | null }) {
  if (!detail) return null;
  const dateLine = formatInfoDateLine(detail.date_created);
  const filename = detail.original_filename || detail.filename || "";
  const camera = formatCameraLine(detail);
  const badge = formatFormatBadge(filename);
  const lens = detail.lens_model?.trim() ?? "";
  const facts = formatMegapixelLine(detail.width, detail.height, formatFileSize(detail.original_filesize));
  const strip = exifStrip(detail);
  const location = formatLocationLine(detail);
  const hasPin = detail.latitude != null && detail.longitude != null;
  const coordinatesOnly = !formatPlaceName(detail) && formatCoordinates(detail.latitude, detail.longitude) !== null;
  const people = (detail.people ?? []).filter((name) => typeof name === "string" && name.trim() !== "");
  const hasDeviceCard = Boolean(camera || lens || facts || strip.length > 0);

  return (
    <div className="info-cards" data-selectable-text>
      {(dateLine || filename || (badge && !camera)) && (
        <section className="info-card" data-testid="info-card-date">
          {dateLine && <div className="info-card__primary">{dateLine}</div>}
          {(filename || (badge && !camera)) && (
            <div className="info-card__secondary info-card__camera">
              <span>{filename}</span>
              {badge && !camera && <span className="info-card__badge">{badge}</span>}
            </div>
          )}
        </section>
      )}
      {hasDeviceCard && (
        <section className="info-card" data-testid="info-card-device">
          {camera && (
            <div className="info-card__row info-card__camera">
              <span className="info-card__primary">{camera}</span>
              {badge && <span className="info-card__badge">{badge}</span>}
            </div>
          )}
          {(lens || facts) && (
            <div className="info-card__row info-card__lens">
              {lens && <div>{lens}</div>}
              {facts && <div>{facts}</div>}
            </div>
          )}
          {strip.length > 0 && (
            <div className="info-card__strip" data-testid="info-exif">
              {strip.map((cell) => (
                <span key={cell.key} className="info-card__cell" data-testid={`info-exif-${cell.key}`}>
                  {cell.text}
                </span>
              ))}
            </div>
          )}
        </section>
      )}
      {(hasPin || location) && (
        <section className="info-card info-card--map" data-testid="info-card-map">
          {hasPin && <MiniMap latitude={detail.latitude as number} longitude={detail.longitude as number} />}
          {location && (
            <div className={`info-card__place${coordinatesOnly ? " info-row--hint" : ""}`} data-testid="info-place">
              {location}
              {coordinatesOnly && <PlaceNamesHint />}
            </div>
          )}
        </section>
      )}
      {(people.length > 0 || detail.albums.length > 0) && (
        <section className="info-card" data-testid="info-card-lists">
          {people.length > 0 && (
            <div className="info-card__row">
              <div className="info-card__label">People</div>
              <div className="info-card__primary">{people.join(", ")}</div>
            </div>
          )}
          {detail.albums.length > 0 && (
            <div className="info-card__row">
              <div className="info-card__label">Albums</div>
              <div className="info-card__primary">{detail.albums.join(", ")}</div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
