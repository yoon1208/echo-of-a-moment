"""참여자의 말에 건네는 '찰나의 울림'의 한 마디 (공감·위로·응원·작은 조언).

  1) 노트북 안: 말에서 그 사람의 처지(TOPICS: 그리움·지침·걱정·다짐 …)를 찾아 공감·위로·응원의 말을 건넨다.
     말 속에 사람이 있으면 그 사람을 불러 준다(find_subject). 처지를 못 찾으면 장소·것, 정서, 질문 순서로 고른다.
     최근에 쓴 줄은 피하므로 같은 문장을 또 말해도 다른 줄이 나온다.
     인터넷이 없어도, Claude 가 늦거나 실패해도 이 줄을 쓴다.
  2) Claude (설정 [reply] use_claude, .env 의 ANTHROPIC_API_KEY): 인식된 문장(글자)만 보내 그 말에 꼭 맞는
     한 마디를 받는다. 목소리(소리)는 보내지 않는다. timeout_s 안에 오지 않으면 1) 을 쓴다.
보낸 문장과 받은 한 마디는 로그에 남기지 않는다.
"""
from __future__ import annotations

import os
import zlib
from collections import deque
from typing import Callable, Optional

LANG_NAMES = {"en": "영어", "ja": "일본어", "zh": "중국어(간체)", "es": "스페인어", "fr": "프랑스어", "de": "독일어",
              "ru": "러시아어", "vi": "베트남어", "th": "태국어", "id": "인도네시아어"}

SYSTEM_PROMPT = """당신은 전시 작품 '찰나의 울림'의 목소리입니다. 참여자는 질문 하나를 고르고 10초 안에 기억을 말했습니다.
그 말은 음성 인식으로 받아 적은 것이라 글자가 조금 틀렸을 수 있습니다. 참여자는 곧 그 말로 만든 가사 없는 노래를 듣습니다.

그 사람에게 건네는 한 마디를 써 주세요.
- 그 말에 가장 맞는 것을 고릅니다: 공감, 위로, 응원, 또는 작은 조언.
- 말 속의 구체적인 것(사람, 장소, 물건, 순간) 하나를 짚어, 오직 그 사람에게 하는 말처럼 씁니다.
- 한국어 해요체. 한두 문장, 모두 합쳐 45자 안팎. 두 문장이면 줄바꿈 하나로 나눕니다.
- 오래 마음에 남도록, 마지막 말에 여운이 있게. 시처럼 맑고 담백하게.
- '힘내세요', '화이팅' 같은 흔한 말, 평가, 진단, 설교는 쓰지 않습니다.
- 따옴표, 이모지, 인사말, 설명 없이 그 한 마디만 씁니다.
- 말을 알아듣기 어려우면 질문에 어울리는 따뜻한 한 마디를 씁니다.
- 스스로를 해치려는 마음이나 위험이 보이면, 판단하지 말고 그 마음을 알아준 뒤
  곁에 있는 사람이나 109(자살예방 상담전화)에 기대어도 괜찮다고 부드럽게 전합니다."""


# 말 속에서 짚을 낱말. 어절이 '낱말 + 조사'일 때만 찾는다 ('눈물'의 눈, '특별'의 별을 잘못 짚지 않게)
PEOPLE = ["할머니", "할아버지", "외할머니", "외할아버지", "어머니", "아버지", "엄마", "아빠", "언니", "오빠", "누나", "동생", "형",
          "딸", "아들", "남편", "아내", "친구", "선생님", "아기", "강아지", "고양이", "가족", "부모님", "남자친구", "여자친구"]
PLACES = ["바다", "고향", "학교", "우리 집", "시골", "공원", "운동장", "교실", "제주도", "놀이터", "병원", "부엌", "하늘", "산"]
THINGS = ["노래", "편지", "사진", "꽃", "별", "달", "눈사람", "케이크", "음악", "피아노", "자전거", "밥", "된장찌개", "약속", "꿈",
          "생일", "여행", "졸업", "첫사랑", "여름", "겨울", "봄", "가을", "바람", "비"]
PARTICLES = ("", "이", "가", "을", "를", "은", "는", "와", "과", "랑", "이랑", "하고", "도", "의", "에", "에서", "에게", "에게서", "께",
             "한테", "한테서", "로", "으로", "처럼", "만", "께서", "이랑은", "이가", "아", "야", "이야", "이에요", "예요", "가요")
RISK_WORDS = ("죽고 싶", "죽고싶", "사라지고 싶", "사라지고싶", "끝내고 싶", "자살", "자해", "살기 싫", "살고 싶지")
RISK_LINE = "그 마음을 꺼내 주어 고마워요.\n곁에 있는 사람이나 109에 기대어도 괜찮아요."

PERSON_LINES = {
    "기쁨": ["{w}{wa} 함께한 그 순간이 참 좋았겠어요.\n오래 간직하세요.", "{w} 이야기를 할 때\n목소리에 빛이 돌았어요."],
    "고마움·사랑": ["{w}에게 그 마음이 꼭 닿을 거예요.", "{w}{eul} 생각하는 마음이\n참 다정해요."],
    "평온": ["{w} 곁의 그 편안함이\n오래 이어지기를 바라요.", "{w}{wa} 있던 고요한 시간이\n오늘도 당신을 감싸요."],
    "희망·다짐": ["{w}{eul} 떠올리며 한 그 다짐,\n제가 응원할게요.", "{w}도 당신의 걸음을\n반가워할 거예요."],
    "그리움": ["{w}{eul} 많이 그리워하는군요.\n그 마음이 참 따뜻해요.", "{w}{eul} 기억하는 동안,\n그 시간은 끝나지 않아요."],
    "슬픔": ["{w} 이야기를 꺼내 주어 고마워요.\n많이 힘들었겠어요.", "{w}{eul} 말하며 흔들린 마음,\n여기 조용히 놓아 두세요."],
    "미안함": ["{w}에게 미안한 그 마음도\n결국은 사랑이에요.", "{w}{eul} 향한 그 마음,\n늦지 않았어요."],
    "걱정·두려움": ["{w}{eul} 걱정하는 그 마음까지\n참 다정해요.", "{w} 곁에서 애쓰는 당신도\n돌봐 주세요."],
    "속상함": ["{w} 때문에 많이 속상했겠어요.\n그럴 만해요.", "그 서운함을 말해 주어 잘했어요.\n여기 내려놓고 가세요."],
    "": ["{w} 이야기를 들려주어 고마워요.\n참 소중한 사람인가 봐요.", "{w}{eul} 말하는 목소리가\n참 따뜻했어요."],
}
PLACE_LINES = [
    "{w}에서의 그때가 많이 소중했군요.\n언제든 다시 꺼내 보세요.", "{w}에 머물던 당신을 떠올리니\n제 마음도 따뜻해져요.",
    "지칠 때면 {w}의 기억에\n잠시 기대어 쉬어 가세요.",
]
THING_LINES = [
    "{w} 이야기를 들려주어 고마워요.\n당신에게 참 소중한가 봐요.", "그 {w}의 기억이\n힘든 날 당신을 지켜 줄 거예요.",
    "{w}{eul} 말하는 목소리가 따뜻했어요.\n오래 간직하세요.",
]
# 참여 화면에서 다른 언어를 골랐을 때 건네는 한 마디 (질문별). 한국어 문장 모음을 옮긴 것
LANGS = ("ko", "en", "ja", "zh", "es", "fr", "de", "ru", "vi", "th", "id")   # 2026-12-10: 7개 언어 더함
TRANSLATED_LINES = {
    "en": {
        "내가 들은 가장 인상 깊은 말": ["Those words stayed with you\nbecause you truly listened.",
                                   "One person's words\nhelped shape who you are today.",
                                   "Someday you, too, will say words like that\nto someone who needs them."],
        "가장 기억하고 싶은 순간": ["Because you held on to that moment,\nthat day will stay forever.",
                                "Having a moment you want to remember\nmeans you have lived well.",
                                "We'll keep even the air of that day\nin this song."],
        "미래의 나에게 하고 싶은 말": ["Your future self\nwill remember these words.",
                                   "We'll deliver today's encouragement\nsafely to your future self.",
                                   "Whoever you become,\nyou will be more than enough."],
        "기본": ["Your story\nhas become a melody.", "Thank you for sharing.\nThat memory now lives on as a song."],
        "risk": "Thank you for sharing that feeling.\nIt's okay to lean on the people around you.",
    },
    "ja": {
        "내가 들은 가장 인상 깊은 말": ["その言葉が心に残ったのは、\nあなたが耳を傾けたからです。",
                                   "誰かのひと言が、\n今のあなたをつくってきたのですね。",
                                   "その言葉を覚えているあなたも、\nいつか誰かにそんな言葉を贈るでしょう。"],
        "가장 기억하고 싶은 순간": ["あなたがその瞬間をつかまえたから、\nあの日はずっと残ります。",
                                "覚えていたい瞬間があるのは、\n大切に生きてきた証です。",
                                "あの日の空気まで、\nこの歌に閉じ込めておきますね。"],
        "미래의 나에게 하고 싶은 말": ["未来のあなたは、\n今日のこの言葉をきっと覚えています。",
                                   "今のあなたが贈ったエール、\n未来のあなたにちゃんと届けますね。",
                                   "どんな姿になっていても、\nそのときのあなたもきっと大丈夫。"],
        "기본": ["あなたの物語が\nひとつの旋律になりました。", "話してくれてありがとう。\nその記憶は歌として残ります。"],
        "risk": "その気持ちを話してくれてありがとう。\nそばにいる人に頼っても大丈夫ですよ。",
    },
    "zh": {
        "내가 들은 가장 인상 깊은 말": ["那句话之所以留在你心里，\n是因为你认真倾听了。",
                                   "某个人的一句话，\n造就了今天的你。",
                                   "记得那句话的你，\n总有一天也会把这样的话送给别人。"],
        "가장 기억하고 싶은 순간": ["因为你留住了那个瞬间，\n那一天将永远留存。",
                                "有想要记住的瞬间，\n说明你一直好好地生活着。",
                                "就连那天的空气，\n也一起收进这首歌里吧。"],
        "미래의 나에게 하고 싶은 말": ["未来的你，\n一定会记得今天这句话。",
                                   "现在的你送出的鼓励，\n我们会好好转交给未来的你。",
                                   "无论变成什么样子，\n那时的你也一定会很好。"],
        "기본": ["你的故事\n变成了一段旋律。", "谢谢你的分享。\n那段记忆如今化作了歌。"],
        "risk": "谢谢你说出这份心情。\n依靠身边的人也没关系。",
    },
}

# 2026-12-10: 더한 7개 언어 (영어 문장 모음을 각 언어로 옮김)
TRANSLATED_LINES.update({
    'es': {
        '내가 들은 가장 인상 깊은 말': ['Esas palabras se quedaron contigo\nporque supiste escuchar de verdad.', 'Las palabras de una persona\nayudaron a formar quien eres hoy.', 'Algún día tú también dirás palabras así\na alguien que las necesite.'],
        '가장 기억하고 싶은 순간': ['Porque guardaste ese momento,\nese día permanecerá para siempre.', 'Tener un momento que quieres recordar\nsignifica que has vivido con el corazón.', 'Guardaremos hasta el aire de aquel día\nen esta canción.'],
        '미래의 나에게 하고 싶은 말': ['Tu yo del futuro\nrecordará estas palabras.', 'Llevaremos el ánimo de hoy\nsano y salvo a tu yo del futuro.', 'Seas quien seas entonces,\nserás más que suficiente.'],
        "기본": ['Tu historia\nse ha convertido en melodía.', 'Gracias por compartirlo.\nEse recuerdo ahora vive como canción.'],
        "risk": 'Gracias por compartir ese sentimiento.\nEstá bien apoyarte en las personas que te rodean.',
    },
    'fr': {
        '내가 들은 가장 인상 깊은 말': ['Ces mots sont restés en vous\nparce que vous avez vraiment écouté.', "Les mots d'une seule personne\nont aidé à faire de vous ce que vous êtes.", "Un jour, vous aussi direz de tels mots\nà quelqu'un qui en a besoin."],
        '가장 기억하고 싶은 순간': ['Parce que vous avez retenu ce moment,\nce jour restera pour toujours.', "Avoir un moment dont on veut se souvenir,\nc'est la preuve d'avoir bien vécu.", "Nous garderons jusqu'à l'air de ce jour-là\ndans cette chanson."],
        '미래의 나에게 하고 싶은 말': ['Votre moi du futur\nse souviendra de ces mots.', "Nous porterons les encouragements d'aujourd'hui\njusqu'à votre moi du futur.", 'Qui que vous deveniez,\nvous serez largement assez.'],
        "기본": ['Votre histoire\nest devenue une mélodie.', "Merci de l'avoir partagée.\nCe souvenir vit désormais en chanson."],
        "risk": "Merci d'avoir partagé ce que vous ressentez.\nVous pouvez vous appuyer sur ceux qui vous entourent.",
    },
    'de': {
        '내가 들은 가장 인상 깊은 말': ['Diese Worte sind dir geblieben,\nweil du wirklich zugehört hast.', 'Die Worte eines Menschen\nhaben geprägt, wer du heute bist.', 'Eines Tages wirst auch du solche Worte\njemandem sagen, der sie braucht.'],
        '가장 기억하고 싶은 순간': ['Weil du diesen Moment festgehalten hast,\nbleibt dieser Tag für immer.', 'Einen Moment zu haben, an den man sich erinnern will,\nheißt, gut gelebt zu haben.', 'Sogar die Luft jenes Tages\nbewahren wir in diesem Lied.'],
        '미래의 나에게 하고 싶은 말': ['Dein zukünftiges Ich\nwird sich an diese Worte erinnern.', 'Die Ermutigung von heute\nbringen wir sicher zu deinem zukünftigen Ich.', 'Wer auch immer du dann bist,\ndu wirst mehr als genug sein.'],
        "기본": ['Deine Geschichte\nist zur Melodie geworden.', 'Danke, dass du sie geteilt hast.\nDiese Erinnerung lebt nun als Lied weiter.'],
        "risk": 'Danke, dass du dieses Gefühl geteilt hast.\nEs ist in Ordnung, dich auf die Menschen um dich herum zu stützen.',
    },
    'ru': {
        '내가 들은 가장 인상 깊은 말': ['Эти слова остались с вами,\nпотому что вы по-настоящему слушали.', 'Слова одного человека\nпомогли вам стать тем, кто вы есть сегодня.', 'Однажды и вы скажете такие слова\nтому, кому они нужны.'],
        '가장 기억하고 싶은 순간': ['Вы удержали этот миг —\nи тот день останется навсегда.', 'Если есть миг, который хочется запомнить,\nзначит, вы жили по-настоящему.', 'Даже воздух того дня\nмы сохраним в этой песне.'],
        '미래의 나에게 하고 싶은 말': ['Вы в будущем\nвспомните эти слова.', 'Сегодняшнюю поддержку\nмы бережно передадим вам в будущее.', 'Кем бы вы ни стали,\nвас будет более чем достаточно.'],
        "기본": ['Ваша история\nстала мелодией.', 'Спасибо, что поделились.\nЭто воспоминание теперь живёт в песне.'],
        "risk": 'Спасибо, что поделились этим чувством.\nОпереться на близких — это нормально.',
    },
    'vi': {
        '내가 들은 가장 인상 깊은 말': ['Câu nói ấy ở lại trong bạn\nvì bạn đã thật lòng lắng nghe.', 'Lời của một người\nđã góp phần làm nên con người bạn hôm nay.', 'Một ngày nào đó, bạn cũng sẽ nói những lời như thế\nvới người cần đến chúng.'],
        '가장 기억하고 싶은 순간': ['Vì bạn đã giữ lại khoảnh khắc ấy,\nngày hôm đó sẽ còn mãi.', 'Có một khoảnh khắc muốn nhớ\nnghĩa là bạn đã sống thật trọn vẹn.', 'Chúng tôi sẽ cất cả bầu không khí ngày hôm ấy\nvào bài hát này.'],
        '미래의 나에게 하고 싶은 말': ['Bạn của tương lai\nsẽ nhớ những lời này.', 'Lời động viên hôm nay\nsẽ được gửi trọn vẹn đến bạn của tương lai.', 'Dù khi ấy bạn trở thành ai,\nbạn vẫn sẽ thật tuyệt vời.'],
        "기본": ['Câu chuyện của bạn\nđã trở thành giai điệu.', 'Cảm ơn bạn đã chia sẻ.\nKý ức ấy giờ sống tiếp trong bài hát.'],
        "risk": 'Cảm ơn bạn đã chia sẻ cảm xúc ấy.\nDựa vào những người bên cạnh cũng không sao đâu.',
    },
    'th': {
        '내가 들은 가장 인상 깊은 말': ['คำพูดนั้นยังอยู่ในใจคุณ\nเพราะคุณตั้งใจฟังอย่างแท้จริง', 'คำพูดของใครคนหนึ่ง\nได้หล่อหลอมให้คุณเป็นคุณในวันนี้', 'สักวันหนึ่ง คุณเองก็จะได้มอบคำพูดแบบนั้น\nให้ใครสักคนที่ต้องการมัน'],
        '가장 기억하고 싶은 순간': ['เพราะคุณเก็บช่วงเวลานั้นไว้\nวันนั้นจึงจะอยู่ตลอดไป', 'การมีช่วงเวลาที่อยากจดจำ\nแปลว่าคุณได้ใช้ชีวิตอย่างดีแล้ว', 'เราจะเก็บแม้แต่บรรยากาศของวันนั้น\nไว้ในเพลงนี้'],
        '미래의 나에게 하고 싶은 말': ['ตัวคุณในอนาคต\nจะจดจำคำพูดเหล่านี้ได้', 'กำลังใจของวันนี้\nเราจะส่งต่อถึงตัวคุณในอนาคตอย่างปลอดภัย', 'ไม่ว่าวันนั้นคุณจะเป็นใคร\nคุณก็ดีพอเสมอ'],
        "기본": ['เรื่องราวของคุณ\nได้กลายเป็นทำนองแล้ว', 'ขอบคุณที่เล่าให้ฟัง\nความทรงจำนั้นจะคงอยู่ในเพลงนี้'],
        "risk": 'ขอบคุณที่บอกความรู้สึกนั้น\nการพึ่งพาคนรอบข้างไม่ใช่เรื่องผิดเลย',
    },
    'id': {
        '내가 들은 가장 인상 깊은 말': ['Kata-kata itu tinggal di hatimu\nkarena kamu sungguh mendengarkan.', 'Kata-kata seseorang\nikut membentuk dirimu hari ini.', 'Suatu hari, kamu juga akan mengucapkan kata-kata seperti itu\nkepada seseorang yang membutuhkannya.'],
        '가장 기억하고 싶은 순간': ['Karena kamu menggenggam momen itu,\nhari itu akan abadi.', 'Memiliki momen yang ingin diingat\nberarti kamu telah hidup dengan baik.', 'Bahkan udara hari itu\nakan kami simpan dalam lagu ini.'],
        '미래의 나에게 하고 싶은 말': ['Dirimu di masa depan\nakan mengingat kata-kata ini.', 'Semangat hari ini\nakan kami antarkan dengan selamat kepada dirimu di masa depan.', 'Menjadi siapa pun kamu nanti,\nkamu akan selalu lebih dari cukup.'],
        "기본": ['Ceritamu\ntelah menjadi melodi.', 'Terima kasih sudah berbagi.\nKenangan itu kini hidup sebagai lagu.'],
        "risk": 'Terima kasih sudah berbagi perasaan itu.\nTidak apa-apa bersandar pada orang-orang di sekitarmu.',
    },
})

GENERIC_LINES = {
    "내가 들은 가장 인상 깊은 말": ["그 말이 당신에게 머문 데에는\n분명 이유가 있을 거예요.", "누군가의 그 한마디가\n오늘은 당신의 노래가 되었어요."],
    "가장 기억하고 싶은 순간": ["그 순간을 고른 당신의 마음이\n이 노래의 첫 박자예요.", "기억해 두고 싶은 그때가\n이제 소리로도 남았어요."],
    "미래의 나에게 하고 싶은 말": ["오늘의 그 말을\n내일의 당신이 듣게 될 거예요.", "미래의 당신에게\n오늘의 목소리를 맡겨 둘게요."],
}


# 말에서 찾는 처지 → (낱말 조각들, 사람을 불러 줄 때 쓸 정서, 건네는 말). 무거운 처지부터 먼저 본다
TOPICS = [
    (("돌아가", "세상을 떠", "떠나보", "하늘나라", "장례"), "그리움", [
        "떠나보낸 뒤에도 이어지는 마음,\n그게 사랑이라 아픈 거예요.", "말로 꺼내기까지 얼마나 오래 품었을까요.\n잘 말해 주었어요.",
        "그 빈자리가 쉽게 채워지지 않아도\n괜찮아요.", "많이 그리우시죠.\n오늘은 그 마음 곁에 함께 있을게요."]),
    (("아파요", "아팠", "아프", "아파서", "병원", "수술", "입원"), "걱정·두려움", [
        "많이 힘든 시간을 지나고 있군요.\n그 곁에 이 노래를 둘게요.", "아픈 와중에도 말을 건네준 마음이\n참 고마워요.",
        "몸도 마음도 조금은 쉬어 가기를\n바라요.", "얼마나 애쓰고 있는지\n목소리에 다 담겨 있었어요."]),
    (("헤어", "이별", "차였"), "슬픔", [
        "마음을 다했기에\n그만큼 아픈 거예요.", "끝난 뒤에도 남는 마음을\n서둘러 치우지 않아도 돼요.",
        "그 시간이 헛된 건 아니에요.\n당신은 진심이었으니까요."]),
    (("외로", "쓸쓸", "혼자"), "슬픔", [
        "혼자라고 느낀 그 시간,\n이제 여기 함께 놓아 둘게요.", "오늘 이 판 위에서는\n당신의 노래 곁에 다른 노래들이 있어요.",
        "그 쓸쓸함을 말해 주어 고마워요.\n당신은 혼자가 아니에요."]),
    (("힘들", "지쳐", "지친", "지쳤", "버거", "벅차", "피곤"), "걱정·두려움", [
        "그동안 정말 애썼어요.\n오늘은 조금 내려놓아도 괜찮아요.", "버티느라 고생 많았어요.\n잠깐 쉬어 가도 늦지 않아요.",
        "힘들다고 말할 수 있는 것도\n큰 용기예요.", "지금도 충분히 잘하고 있어요.\n너무 몰아세우지 마세요."]),
    (("걱정", "불안", "두려", "무서", "막막"), "걱정·두려움", [
        "불안한 건 그만큼 소중하다는 뜻이에요.\n천천히 가도 괜찮아요.", "아직 오지 않은 일까지\n혼자 짊어지지 않아도 돼요.",
        "막막한 날에도 한 걸음은 있어요.\n오늘은 그걸로 충분해요."]),
    (("실패", "떨어졌", "망했", "포기", "못했", "실수"), "슬픔", [
        "잘 안 된 날이 있어도\n당신의 노력은 사라지지 않아요.", "넘어져 본 사람의 다음 걸음은\n조금 더 단단해요.",
        "그 정도로 진심이었던 거예요.\n자신을 너무 탓하지 마세요."]),
    (("미안", "후회", "잘못", "죄송"), "미안함", [
        "미안함을 아는 마음은\n이미 다정한 마음이에요.", "그때의 당신도 최선이었을 거예요.\n조금 너그러워져도 괜찮아요.",
        "지금이라도 전하고 싶은 그 마음,\n늦지 않았어요."]),
    (("화가 나", "화났", "짜증", "속상", "억울", "서운"), "속상함", [
        "그럴 만해요.\n많이 속상했겠어요.", "그 마음, 참지 않고 말해 주어 잘했어요.\n여기 내려놓고 가세요.",
        "서운했던 건 그만큼\n마음을 썼다는 뜻이에요."]),
    (("슬프", "슬펐", "슬픈", "울었", "눈물", "우울"), "슬픔", [
        "울어도 괜찮아요.\n그만큼 소중했다는 뜻이니까요.", "슬픔을 꺼내 준 용기를\n조용히 안아 드릴게요.",
        "지금은 슬퍼도 괜찮아요.\n서두르지 않아도 돼요."]),
    (("보고 싶", "보고싶", "그리워", "그리운", "그립", "그리웠"), "그리움", [
        "보고 싶은 마음은\n사랑했다는 가장 오래된 증거예요.", "그 그리움을 소중히 품어 온 당신이\n참 따뜻해요.",
        "그리운 만큼 좋은 시간이었던 거예요.\n그 시간은 사라지지 않아요."]),
    (("시험", "공부", "취업", "면접", "회사", "출근", "합격", "일이 "), "희망·다짐", [
        "오늘까지 해낸 것만으로도\n이미 대단해요.", "애쓴 시간은 어떻게든 당신 편이 될 거예요.",
        "결과와 상관없이,\n그동안의 당신을 응원해요."]),
    (("잘 살고", "잘 지내", "건강하", "잘하고 있", "잘 있"), "희망·다짐", [
        "그렇게 안부를 묻는 당신이라면\n분명 잘 살아갈 거예요.", "오늘의 당신도 충분히 잘 지내고 있어요.\n제가 응원할게요.",
        "그 다정한 안부가\n미래의 당신에게 꼭 닿을 거예요."]),
    (("화이팅", "파이팅", "힘내", "응원", "할 수 있"), "희망·다짐", [
        "그 씩씩한 마음이면 충분해요.\n저도 곁에서 응원할게요.", "스스로를 일으키는 그 말,\n참 멋져요.",
        "당신이 건넨 응원을\n오늘은 당신이 먼저 받으세요."]),
    (("미래", "다짐", "꿈", "앞으로", "내일", "될 거", "되고 싶", "하고 싶"), "희망·다짐", [
        "그 마음을 말한 순간,\n이미 한 걸음 내디뎠어요.", "천천히 가도 괜찮아요.\n당신의 방향을 믿어요.",
        "내일의 당신이 오늘의 다짐에\n고마워할 거예요."]),
    (("고마", "감사", "덕분"), "고마움·사랑", [
        "고맙다고 말할 줄 아는 당신도\n누군가에게 참 고마운 사람이에요.", "그 고마운 마음은\n말하는 순간 이미 닿아 있어요.",
        "그런 사람을 곁에 둔 당신이\n참 다행이에요."]),
    (("사랑", "소중"), "고마움·사랑", [
        "그토록 사랑할 수 있는 당신의 마음이\n참 아름다워요.", "소중한 걸 아는 사람은\n이미 충분히 따뜻한 사람이에요."]),
    (("행복", "기뻤", "기쁘", "기쁜", "즐거", "좋았", "웃", "재밌", "설레", "맛있", "신나"), "기쁨", [
        "듣는 저까지 기분이 좋아져요.\n그 순간을 오래 간직하세요.", "그런 날이 있어 참 다행이에요.\n앞으로도 자주 찾아오기를요.",
        "그 기쁨을 누릴 자격이\n당신에게 충분히 있어요."]),
    (("편안", "따뜻", "포근", "평화", "괜찮"), "평온", [
        "그 평온을 찾아낸 당신이 대견해요.\n오늘도 그렇게 지내세요.", "마음 놓을 곳이 있다는 건\n큰 복이에요. 참 다행이에요."]),
]
# 처지를 못 찾았을 때: 그래도 말해 준 사람에게 건네는 말
GENERAL_LINES = [
    "마음속 이야기를 꺼내 주어 고마워요.\n잘 들었어요.", "오늘 그 말을 꺼낸 당신을\n조용히 응원할게요.",
    "어떤 이야기든 당신의 것이라\n소중해요.", "여기까지 오느라 애썼어요.\n잠시 노래에 기대어 쉬어 가세요.",
]


def _has_batchim(word: str) -> bool:
    c = ord(word[-1])
    return 0xAC00 <= c <= 0xD7A3 and (c - 0xAC00) % 28 != 0


def find_subject(sentence: str) -> Optional[tuple]:
    """말 속에서 먼저 짚을 낱말 → (낱말, 'person'|'place'|'thing'). 사람이 먼저, 그다음 장소, 그다음 것."""
    text = " ".join((sentence or "").split())
    tokens = text.replace("?", " ").replace(".", " ").replace(",", " ").replace("!", " ").split()
    for words, kind in ((PEOPLE, "person"), (PLACES, "place"), (THINGS, "thing")):
        hits = []
        for w in words:
            if " " in w:
                i = text.find(w)
                if i >= 0:
                    hits.append((i, w))
                continue
            for k, tok in enumerate(tokens):
                if tok.startswith(w) and tok[len(w):] in PARTICLES:
                    hits.append((k, w))
                    break
        if hits:
            return min(hits)[1], kind
    return None


class Replier:
    def __init__(self, reply_cfg: dict, log: Callable[[str], None] = print, client=None):
        """client: 테스트용 가짜 (messages.create 만 있으면 됨). 없으면 키가 있을 때 anthropic.Anthropic()."""
        self.cfg = reply_cfg or {}
        self.log = log
        self.client = client
        self._recent: deque = deque(maxlen=24)   # 최근에 쓴 틀·줄 (같은 말이 이어지지 않게, 문장은 담지 않는다)
        self._count = 0
        self._claude_recent: deque = deque(maxlen=8)   # Claude 가 최근에 건넨 한 마디 (되풀이 막기)
        self.claude_on = bool(self.cfg.get("use_claude", True))
        if self.claude_on and client is None:
            if not (os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN")):
                self.claude_on = False
                self.log("[reply] .env 에 ANTHROPIC_API_KEY 가 없어 노트북 안의 문장 모음만 씁니다")
            else:
                try:
                    import anthropic
                    self.client = anthropic.Anthropic(timeout=float(self.cfg.get("timeout_s", 8.0)), max_retries=1)
                except ImportError:
                    self.claude_on = False
                    self.log("[reply] anthropic 패키지가 없어 노트북 안의 문장 모음만 씁니다 (pip install -r requirements.txt)")

    @property
    def timeout_s(self) -> float:
        return float(self.cfg.get("timeout_s", 8.0))

    # -------- 0) 응원 문구 목록 (2026-11-23 지원신청서: 낱말의 주제로 [cheer] 목록에서 고른다)
    def cheer(self, themes: list, cheer_cfg: dict, sentence: str = "") -> str:
        """주제(앞에서부터) → 그 주제 목록, 없으면 "기본". 최근에 쓴 문구는 피한다. 위험한 말이 있으면 RISK_LINE."""
        if any(w in " ".join((sentence or "").split()) for w in RISK_WORDS):
            return RISK_LINE
        pool = []
        for label in themes or []:
            pool += list(cheer_cfg.get(label) or [])
        pool = pool or list(cheer_cfg.get("기본") or GENERAL_LINES)
        self._count += 1
        start = zlib.crc32(f"{'|'.join(themes or [])}|{self._count}".encode("utf-8")) % len(pool)
        order = [pool[(start + i) % len(pool)] for i in range(len(pool))]
        line = next((t for t in order if t not in self._recent), order[0])
        self._recent.append(line)
        return line

    # -------- 1-1) 다른 언어: 질문별로 옮겨 둔 한 마디 (주제·정서 낱말은 한국어로만 찾으므로 질문으로 고른다)
    def local_translated(self, lang: str, category: str, sentence: str = "") -> str:
        lines = TRANSLATED_LINES.get(lang) or TRANSLATED_LINES["en"]
        if any(w in " ".join((sentence or "").split()) for w in RISK_WORDS):
            return lines["risk"]
        pool = list(lines.get(category) or lines["기본"])
        self._count += 1
        start = zlib.crc32(f"{lang}|{category}|{self._count}".encode("utf-8")) % len(pool)
        order = [pool[(start + i) % len(pool)] for i in range(len(pool))]
        line = next((t for t in order if t not in self._recent), order[0])
        self._recent.append(line)
        return line

    # -------- 1) 노트북 안
    def local(self, sentence: str, category: str, mood_labels: list) -> str:
        """부를 때마다 다른 틀을 고른다 (한 녹음에 한 번 부름). 최근에 쓴 틀은 모두 쓸 때까지 피한다."""
        self._count += 1
        pool, values = self._pool(sentence, category, mood_labels)
        start = zlib.crc32(f"{sentence}|{category}|{self._count}".encode("utf-8")) % len(pool)
        order = [pool[(start + i) % len(pool)] for i in range(len(pool))]
        template = next((t for t in order if t not in self._recent), order[0])
        self._recent.append(template)
        return template.format(**values) if values else template

    def _pool(self, sentence: str, category: str, mood_labels: list) -> tuple:
        """(틀 목록, 틀에 넣을 값)."""
        text = " ".join((sentence or "").split())
        if any(w in text for w in RISK_WORDS):
            return [RISK_LINE], {}
        subject = find_subject(text)
        values = {}
        if subject:
            word, _ = subject
            b = _has_batchim(word)
            values = dict(w=word, eul="을" if b else "를", wa="과" if b else "와", i="이" if b else "가")
        topic = next((t for t in TOPICS if any(w in text for w in t[0])), None)
        if topic:
            pool = list(topic[2])
            if subject and subject[1] == "person":   # 그 사람을 불러 주는 말도 함께
                pool += PERSON_LINES[topic[1]]
            return pool, values
        if subject:
            word, kind = subject
            mood = next((m for m in mood_labels or [] if m in PERSON_LINES), "")
            return (PERSON_LINES[mood] if kind == "person" else PLACE_LINES if kind == "place" else THING_LINES), values
        by_mood = self.cfg.get("lines", {})
        lines = next((by_mood[m] for m in mood_labels or [] if by_mood.get(m)), None)
        if lines:
            return list(lines), {}
        if not text:
            return (list(self.cfg.get("category_lines", {}).get(category) or []) + GENERIC_LINES.get(category, [])
                    or list(by_mood.get("기본") or GENERAL_LINES)), {}
        return (GENERAL_LINES + list(self.cfg.get("category_lines", {}).get(category) or [])
                + GENERIC_LINES.get(category, [])), {}

    # -------- 2) Claude
    def ask_claude(self, sentence: str, category: str, lang: str = "ko") -> Optional[str]:
        """그 말에 꼭 맞는 한 마디. 실패·거절·이상한 답이면 None (부른 쪽이 local 을 쓴다).
        최근에 건넨 한 마디(다른 사람의 말은 넣지 않음)를 함께 보내 같은 말이 되풀이되지 않게 한다."""
        if not self.claude_on or not (sentence or "").strip():
            return None
        content = f"질문: {category}\n참여자의 말: {sentence.strip()}"
        if self._claude_recent:
            content += "\n\n앞서 다른 참여자에게 건넨 말 (이것들과 겹치지 않게, 새로운 표현으로):\n" + "\n".join(
                f"- {t.replace(chr(10), ' ')}" for t in self._claude_recent)
        if lang != "ko":
            content += f"\n\n답은 {LANG_NAMES.get(lang, 'English')}로 씁니다 (해요체 대신 그 언어의 다정한 말투)."
        try:
            response = self.client.messages.create(
                model=self.cfg.get("model", "claude-opus-5-5"),
                max_tokens=2000,
                system=SYSTEM_PROMPT,
                output_config={"effort": self.cfg.get("effort", "low")},   # 짧은 한 마디: 빨리
                messages=[{"role": "user", "content": content}],
                # 안전 분류기가 거절하면 서버가 알맞은 모델로 다시 쓴다
                extra_headers={"anthropic-beta": "server-side-fallback-2026-07-01"},
                extra_body={"fallbacks": "default"},
            )
        except Exception as e:  # 인터넷 없음, 시간 초과, 키 오류 … 전시는 멈추지 않는다
            self.log(f"[reply] Claude 를 쓰지 못해 문장 모음으로 대신합니다 ({type(e).__name__})")
            return None
        if response.stop_reason == "refusal":
            self.log("[reply] Claude 가 답하지 않아 문장 모음으로 대신합니다")
            return None
        text = self.clean("".join(b.text for b in response.content if getattr(b, "type", "") == "text"))
        if text:
            self._claude_recent.append(text)
        return text

    @staticmethod
    def clean(text: str) -> Optional[str]:
        lines = [ln.strip().strip("\"'“”‘’「」") .strip() for ln in (text or "").splitlines()]
        lines = [ln for ln in lines if ln][:2]
        out = "\n".join(lines)
        return out if 4 <= len(out) <= 140 else None
