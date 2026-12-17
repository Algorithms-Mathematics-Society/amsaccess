import { productMedia, type ProductMediaKey } from "@/app/(marketing)/product/product-media";
import { ProductImage } from "./ProductImage";
import styles from "./ProductShot.module.css";

/** One framed 16:10 product screen. Every marketing screenshot goes through here. */
export function ProductShot({ name, sizes, priority = false, caption = true }: {
  name: ProductMediaKey;
  sizes: string;
  priority?: boolean;
  caption?: boolean;
}) {
  const media = productMedia[name];
  return (
    <figure className={styles.shot} data-product-media={name}>
      <div className={styles.frame}>
        <ProductImage {...media} sizes={sizes} priority={priority} />
      </div>
      {caption && <figcaption>{media.caption}</figcaption>}
    </figure>
  );
}
