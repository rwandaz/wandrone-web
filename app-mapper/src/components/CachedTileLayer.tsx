import { createLayerComponent } from "@react-leaflet/core";
import L from "leaflet";
import {
  buildTileKey,
  buildTileUrl,
  getTileFromCache,
  putTileInCache,
  type BaseMapId,
} from "../lib/tileCache";

class OfflineTileLayer extends L.TileLayer {
  baseType: BaseMapId;

  constructor(urlTemplate: string, baseType: BaseMapId, options?: L.TileLayerOptions) {
    super(urlTemplate, options);
    this.baseType = baseType;
  }

  override createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const img = document.createElement("img");
    L.DomEvent.on(img, "load", () => done(undefined, img));
    L.DomEvent.on(img, "error", () => done(undefined, img));

    const isGoogleLayer =
      this.baseType === "googleHybrid" || this.baseType === "googleSatellite";
    if (!isGoogleLayer && (this.options.crossOrigin || this.options.crossOrigin === "")) {
      img.crossOrigin = this.options.crossOrigin === true ? "" : this.options.crossOrigin;
    }
    img.alt = "";
    img.setAttribute("role", "presentation");

    const key = buildTileKey(this.baseType, coords.z, coords.x, coords.y);
    const networkUrl = buildTileUrl(this.baseType, coords.z, coords.x, coords.y);

    if (isGoogleLayer) {
      img.src = networkUrl;
      return img;
    }

    getTileFromCache(key)
      .then(async (cachedBlob) => {
        if (cachedBlob) {
          const objUrl = URL.createObjectURL(cachedBlob);
          img.addEventListener("load", () => URL.revokeObjectURL(objUrl), { once: true });
          img.src = objUrl;
          return;
        }
        try {
          const resp = await fetch(networkUrl, { mode: "cors" });
          if (resp.ok) {
            const blob = await resp.blob();
            void putTileInCache(key, blob, "auto");
            const objUrl = URL.createObjectURL(blob);
            img.addEventListener("load", () => URL.revokeObjectURL(objUrl), { once: true });
            img.src = objUrl;
            return;
          }
        } catch {
          // fallback directly to network URL if CORS fetch blocked
        }
        img.src = networkUrl;
      })
      .catch(() => {
        img.src = networkUrl;
      });

    return img;
  }
}

interface CachedTileLayerProps extends L.TileLayerOptions {
  baseType: BaseMapId;
  url: string;
}

export const CachedTileLayer = createLayerComponent<OfflineTileLayer, CachedTileLayerProps>(
  (props, ctx) => {
    const { url, baseType, ...options } = props;
    const instance = new OfflineTileLayer(url, baseType, options);
    return { instance, context: ctx };
  },
  (instance, props, prevProps) => {
    if (props.baseType !== prevProps.baseType) {
      instance.baseType = props.baseType;
      instance.setUrl(props.url);
    } else if (props.url !== prevProps.url) {
      instance.setUrl(props.url);
    }
    if (props.opacity !== prevProps.opacity && props.opacity !== undefined) {
      instance.setOpacity(props.opacity);
    }
    if (props.zIndex !== prevProps.zIndex && props.zIndex !== undefined) {
      instance.setZIndex(props.zIndex);
    }
  },
);
