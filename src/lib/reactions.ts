import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { UserProfile, VideoItem, VideoReaction } from '../types/app';

export async function toggleVideoReactionField(
  video: VideoItem,
  userProfile: UserProfile,
  currentReaction: VideoReaction | null,
  field: 'liked' | 'voted'
): Promise<VideoReaction> {
  if (userProfile.isBanned) {
    throw new Error('គណនីរបស់អ្នកត្រូវបានផ្អាកសិទ្ធិ។');
  }

  const prevLiked = Boolean(currentReaction?.liked);
  const prevVoted = Boolean(currentReaction?.voted);
  const nextLiked = field === 'liked' ? !prevLiked : prevLiked;
  const nextVoted = field === 'voted' ? !prevVoted : prevVoted;

  const delta =
    field === 'liked'
      ? nextLiked
        ? 1
        : -1
      : nextVoted
      ? 1
      : -1;

  const batch = writeBatch(db);
  const reactionRef = doc(db, 'videos', video.id, 'reactions', userProfile.uid);
  const videoRef = doc(db, 'videos', video.id);

  const nextReaction: VideoReaction = {
    uid: userProfile.uid,
    liked: nextLiked,
    voted: nextVoted,
  };

  batch.set(reactionRef, {
    uid: userProfile.uid,
    liked: nextLiked,
    voted: nextVoted,
    updatedAt: serverTimestamp(),
  });

  if (field === 'liked') {
    const baseLikes = Math.max(0, Number(video.likesCount) || 0);
    batch.update(videoRef, {
      likesCount: Math.max(0, baseLikes + delta),
      updatedAt: serverTimestamp(),
    });
  } else {
    const baseVotes = Math.max(0, Number(video.votesCount) || 0);
    batch.update(videoRef, {
      votesCount: Math.max(0, baseVotes + delta),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return nextReaction;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `videos/${video.id}/reactions/${userProfile.uid}`);
    throw err;
  }
}

export function isShortVideoItem(video: VideoItem): boolean {
  return video.contentType === 'short' || video.category === 'Shorts';
}
