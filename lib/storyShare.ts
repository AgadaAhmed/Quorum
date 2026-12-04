import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** The tall card for WhatsApp Status / Instagram stories: the invite, or the recap after it happened. */
export const storyCardUrl = (code: string, recap: boolean) =>
  `https://quorums.co.za/og/story/${recap ? 'recap/' : ''}${encodeURIComponent(code)}.png`;

/** Download the card and open the share sheet (WhatsApp → My status, Instagram → Story…). */
export async function shareStoryCard(code: string, recap: boolean): Promise<void> {
  const dest = new File(Paths.cache, `quorum-${recap ? 'recap' : 'invite'}-${code}-${Date.now()}.png`);
  const file = await File.downloadFileAsync(storyCardUrl(code, recap), dest);
  if (!(await Sharing.isAvailableAsync())) throw new Error('sharing-unavailable');
  await Sharing.shareAsync(file.uri, {
    mimeType: 'image/png',
    dialogTitle: recap ? 'Share the recap' : 'Share to your Status',
  });
}
