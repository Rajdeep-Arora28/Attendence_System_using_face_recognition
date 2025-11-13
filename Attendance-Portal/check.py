# import os

# # Exact path to your image
# img_path = r"E:\copy\Attendance-Portal\public\assets\uploads\102313002.jpg"

# # Check if file exists
# if os.path.exists(img_path):
#     print("✅ Image exists at:", img_path)
# else:
#     print("❌ Image NOT found at:", img_path)


# import dlib
# import cv2

# # Load image
# img_path = r"E:\copy\Attendance-Portal\public\assets\uploads\102313002.jpg"
# img = cv2.imread(img_path)

# # Convert to RGB
# img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)

# # Load face detector
# detector = dlib.get_frontal_face_detector()

# # Detect faces
# faces = detector(img_rgb)
# print("Faces detected:", len(faces))

# # Optional: Draw rectangles and save to check
# for i, face in enumerate(faces):
#     cv2.rectangle(img, (face.left(), face.top()), (face.right(), face.bottom()), (0, 255, 0), 2)
# cv2.imwrite("test_detected.jpg", img)
# print("Image with rectangles saved as test_detected.jpg")


import dlib
import cv2

# Load image
img_path = r"E:\copy\Attendance-Portal\public\assets\uploads\102313002.jpg"
img = cv2.imread(img_path)
img_rgb = cv2.cvtColor(img, cv2.COLOR_BGR2RGB)

# Load models
detector = dlib.get_frontal_face_detector()
sp = dlib.shape_predictor(r"E:\copy\Attendance-Portal\shape_predictor_68_face_landmarks.dat")
facerec = dlib.face_recognition_model_v1(r"E:\copy\Attendance-Portal\dlib_face_recognition_resnet_model_v1.dat")

# Detect faces
faces = detector(img_rgb)

if len(faces) == 0:
    print("No faces detected")
else:
    for i, face in enumerate(faces):
        # Get landmarks
        shape = sp(img_rgb, face)
        
        # Compute descriptor
        descriptor = facerec.compute_face_descriptor(img_rgb, shape)
        print(f"Face {i} descriptor:", descriptor[:5], "...")  # Print first 5 values as sample
