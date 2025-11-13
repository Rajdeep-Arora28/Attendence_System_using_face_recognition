import dlib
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