export class UpdateProfileDto {
  name?: string;
  brandProfile?: {
    identity?: {
      faceDescription?: string;
      bodyType?: string;
      skinTone?: string;
      hair?: string;
    };
    style?: {
      preferredAngles?: string[];
      clothingStyle?: string;
      colorPalette?: string[];
      aesthetic?: string;
    };
    constraints?: {
      neverShow?: string[];
      alwaysInclude?: string[];
    };
  };
}
