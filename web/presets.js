// Shared by the editor and both providers. Keep the dropdown, layer labels
// and the text shown in the preset editor in sync.
export const presets = {
  general: {
    label: 'Use prompt',
    en: 'Use as visual guidance for the requested change.',
    zh: '按照修改描述使用这张参考图，只参考描述中指定的内容。',
  },
  face: {
    label: 'Face',
    en: 'Match the facial identity and features of the reference. Keep the target head angle, expression, hairstyle and lighting unless asked otherwise.',
    zh: '让人物的长相和五官与参考图一致。除非另有要求，保留原图的头部角度、表情、发型和光线。',
  },
  makeup: {
    label: 'Makeup',
    en: 'Match only the makeup in the painted areas. Adapt the eye shadow, eyeliner, lashes, brow makeup, blush, contour, highlights and lip color to the original face. Preserve the original identity, facial features, face shape, eye color, skin tone and texture, expression and lighting.',
    zh: '只参考妆容，在涂抹区域内仿照参考图的眼影、眼线、睫毛、眉妆、腮红、修容、高光和唇色。让妆容自然贴合原来的脸。保留原人物的长相、五官、脸型、瞳色、肤色、皮肤纹理、表情和光线。',
  },
  contacts: {
    label: 'Contact lenses',
    en: 'Match only the iris color, pattern and outer ring of the reference lenses. Preserve pupil position, gaze, eye shape, reflections, makeup and the original face.',
    zh: '只参考美瞳的颜色、花纹和外圈。保留原图的瞳孔位置、视线方向、眼形、眼中反光、妆容和长相。',
  },
  hairstyle: {
    label: 'Hairstyle',
    en: 'Match the cut, length, parting, bangs and styling of the reference hair. Fit it to the original head angle. Keep the original hair color, face and lighting.',
    zh: '参考头发的长度、分缝、刘海和造型，贴合原人物的头部角度。保留原来的发色、长相和光线。',
  },
  hairColor: {
    label: 'Hair color',
    en: 'Match only the hair color, including roots, highlights and gradients. Preserve the original hairstyle, individual strands, shadows, face and skin tone.',
    zh: '只参考发色，包括发根、挑染和渐变。保留原图的发型、发丝细节、阴影、长相和肤色。',
  },
  body: {
    label: 'Body shape',
    en: 'Match the reference body proportions and silhouette. Keep the original pose, face, outfit and camera angle unless asked otherwise. Adapt the garment fit naturally.',
    zh: '参考人物的身材比例和轮廓，让衣服自然贴合。除非另有要求，保留原来的姿势、长相、服装和拍摄角度。',
  },
  outfit: {
    label: 'Outfit',
    en: 'Use the reference clothing, fitted to the target person. Keep their identity and body proportions.',
    zh: '换上参考图中的服装，让衣服自然合身。保留原人物的长相和身材比例。',
  },
  accessories: {
    label: 'Accessories',
    en: 'Copy only the accessories corresponding to the painted area. Match their materials, scale, perspective, placement and shadows to the original scene. Preserve the face, hair and clothing around them.',
    zh: '只参考涂抹位置对应的饰品。还原饰品材质，让大小、角度、佩戴位置和阴影符合原图。保留周围的五官、头发和服装。',
  },
  pose: {
    label: 'Pose',
    en: 'Use the reference pose while preserving the target identity and clothing.',
    zh: '参考人物的姿势，保留原人物的长相和服装。',
  },
  lighting: {
    label: 'Lighting',
    en: 'Match the light direction, softness, intensity and shadow pattern of the reference. Blend with the surrounding light. Preserve the original subject, shapes, materials and scene.',
    zh: '参考光线方向、软硬、亮度和阴影分布，与周围光线自然衔接。保留原图的人物、物体形状、材质和场景。',
  },
  grading: {
    label: 'Color grading',
    en: 'Match only the color palette, white balance, contrast and saturation. Preserve the original details, light direction, composition and subject.',
    zh: '只参考配色、白平衡、对比度和饱和度。保留原图的细节、光线方向、构图和主体。',
  },
  style: {
    label: 'Style',
    en: 'Use the visual style and materials of the reference for the masked region.',
    zh: '在涂抹区域内参考这张图的视觉风格和材质。',
  },
};

export function isGuided({ role, instruction }) {
  return (
    role !== 'general' ||
    !!(instruction && instruction !== presets.general.en && instruction !== presets.general.zh)
  );
}
