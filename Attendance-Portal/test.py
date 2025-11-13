import dlib
import cv2

PREDICTOR_PATH = r"E:\copy\Attendance-Portal\.venv\Lib\site-packages\face_recognition_models\models\shape_predictor_68_face_landmarks.dat"
FACEREC_MODEL_PATH = r"E:\copy\Attendance-Portal\.venv\Lib\site-packages\face_recognition_models\models\dlib_face_recognition_resnet_model_v1.dat"

detector = dlib.get_frontal_face_detector()
sp = dlib.shape_predictor(PREDICTOR_PATH)
facerec = dlib.face_recognition_model_v1(FACEREC_MODEL_PATH)

img_path = r"E:\copy\Attendance-Portal\public\assets\uploads\102313002.jpg"
img = cv2.imread(img_path)

dets = detector(img, 1)
print("Faces detected:", len(dets))

for k, d in enumerate(dets):
    shape = sp(img, d)
    descriptor = facerec.compute_face_descriptor(img, shape)
    print("Descriptor length:", len(descriptor))
