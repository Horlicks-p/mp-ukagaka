"""Check regional palette choices against identical inks outside the head."""
import unittest

import numpy as np

from winter_palette import WinterPalette


class WinterPaletteTest(unittest.TestCase):
    def test_highlights_and_folds_follow_the_pose(self):
        # Use a reference that keeps each test ink unchanged in the Lab pass.
        pale = (249, 248, 253, 255)
        blue = (133, 167, 206, 255)
        pupil = (52, 25, 29, 255)
        frame = np.zeros((200, 3, 4), dtype=np.uint8)
        frame[[79, 89, 170], 1] = pale
        frame[[110, 190], 1] = blue
        frame[90, 1] = pupil
        frame[60, 1] = (255, 255, 255, 0)
        frame[50, 1] = (210, 200, 220, 255)
        palette = WinterPalette(frame)
        frames = {"up": frame, "down": np.roll(frame, 1, axis=0)}
        result = palette.clean_frames(frames)
        expected = frame.copy()
        expected[79, 1, :3] = (254, 253, 254)
        expected[110, 1, :3] = (119, 153, 194)
        np.testing.assert_array_equal(result["up"], expected)
        np.testing.assert_array_equal(result["down"], np.roll(expected, 1, axis=0))


if __name__ == "__main__":
    unittest.main()
