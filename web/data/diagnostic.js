window.TEXTBOOK_DATA.diagnostic = {
  id: "diagnostic",
  titleRu: "Гото́вы к B1?",
  titleEn: "A2 → B1 Diagnostic Self-Check",
  intro: "Take 15 minutes to test your core A2 foundations across 18 questions. Your answers are scored automatically by category so you know right away if any A2 corner deserves a quick tune-up before Unit 1.",
  sections: [
    {
      id: "cases",
      title: "Part 1: Singular Cases",
      subtitle: "Choose the grammatically correct form to complete each sentence.",
      questions: [
        {
          id: "d1",
          prompt: "У меня́ сего́дня нет ________ (свобо́дное вре́мя).",
          options: ["свобо́дное вре́мя", "свобо́дного вре́мени", "свобо́дному вре́мени", "свобо́дным вре́менем"],
          answer: 1,
          explanation: "нет always triggers Genitive. Вре́мя is an irregular -мя neuter noun (вре́мя → вре́мени in Gen./Dat./Prep. sg.)."
        },
        {
          id: "d2",
          prompt: "Я вчера́ звони́л ________ (мой ста́рый друг), но он не взял тру́бку.",
          options: ["моего́ ста́рого дру́га", "моему́ ста́рому дру́гу", "с мои́м ста́рым дру́гом", "о моём ста́ром дру́ге"],
          answer: 1,
          explanation: "звони́ть takes the Dative (literally 'to ring to someone')."
        },
        {
          id: "d3",
          prompt: "В университе́те я ча́сто пил ко́фе с ________ (молоко́ и са́хар).",
          options: ["молоко́ и са́хар", "молока́ и са́хара", "молоку́ и са́хару", "молоко́м и са́харом"],
          answer: 3,
          explanation: "с meaning 'with' always governs the Instrumental case."
        },
        {
          id: "d4",
          prompt: "Мы хорошо́ зна́ем ________ (э́та но́вая колле́га).",
          options: ["э́та но́вая колле́га", "э́ту но́вую колле́гу", "э́той но́вой колле́ги", "э́той но́вой колле́ге"],
          answer: 1,
          explanation: "знать takes Accusative. Nouns ending in -а/-я take -у/-ю in Accusative singular."
        },
        {
          id: "d5",
          prompt: "Моя́ сестра́ сейча́с живёт в ________ (большо́й ю́жный го́род).",
          options: ["большо́й ю́жный го́род", "большо́го ю́жного го́рода", "большо́м ю́жном го́роде", "большо́му ю́жному го́роду"],
          answer: 2,
          explanation: "жить в answers где? (static location) → Prepositional case."
        },
        {
          id: "d6",
          prompt: "Ле́стница на ________ (второ́й эта́ж) нале́во, а кафе́ нахо́дится на ________ (пе́рвый эта́ж).",
          options: ["второ́й эта́ж / пе́рвом этаже́", "второ́м этаже́ / пе́рвый эта́ж", "второ́го этажа́ / пе́рвом этаже́", "второ́й эта́ж / пе́рвый эта́ж"],
          answer: 0,
          explanation: "ле́стница на (+ Acc.) signals direction (куда́? → второ́й эта́ж); находи́ться на (+ Prep.) signals location (где? → пе́рвом этаже́)."
        }
      ]
    },
    {
      id: "aspect",
      title: "Part 2: Basic Verbal Aspect (НСВ vs. СВ)",
      subtitle: "Pick the verb that fits the intended aspectual nuance.",
      questions: [
        {
          id: "d7",
          prompt: "Весь ве́чер в суббо́ту я ________ интере́сную кни́гу. (focus on duration/process)",
          options: ["чита́л", "прочита́л"],
          answer: 0,
          explanation: "Весь ве́чер ('all evening') emphasizes duration/process → Imperfective (НСВ)."
        },
        {
          id: "d8",
          prompt: "Наконе́ц-то я ________ э́ту дли́нную статью́! Тепе́рь мо́жем её обсуди́ть. (completed result)",
          options: ["чита́л", "прочита́л"],
          answer: 1,
          explanation: "Наконе́ц-то ('finally') + tangible result → Perfective (СВ)."
        },
        {
          id: "d9",
          prompt: "Ка́ждое у́тро Анто́н ________ ча́шку чёрного ко́фе. (habitual action)",
          options: ["пьёт", "вы́пьет"],
          answer: 0,
          explanation: "Ка́ждое у́тро signals a repeated habit → Imperfective present (пьёт). Вы́пьет is Perfective future!"
        },
        {
          id: "d10",
          prompt: "За́втра ве́чером я обяза́тельно ________ тебе́ и всё расскажу́. (single future promise)",
          options: ["бу́ду писа́ть", "напишу́"],
          answer: 1,
          explanation: "A single, specific completed future action uses the Perfective simple future (напишу́)."
        }
      ]
    },
    {
      id: "motion",
      title: "Part 3: Unprefixed Verbs of Motion",
      subtitle: "Choose between идти́/ходи́ть and е́хать/е́здить.",
      questions: [
        {
          id: "d11",
          prompt: "Приве́т! Ты куда́ сейча́с ________? (on foot, one direction right now)",
          options: ["хо́дишь", "идёшь", "е́здишь", "ходи́л"],
          answer: 1,
          explanation: "One direction in progress right now on foot → unidirectional идти́ (идёшь)."
        },
        {
          id: "d12",
          prompt: "Ле́том мы ча́сто ________ на мо́ре на маши́не. (repeated trips by transport)",
          options: ["е́дем", "хо́дим", "е́здим", "идём"],
          answer: 2,
          explanation: "Repeated trips (ча́сто) by vehicle (на маши́не) → multidirectional е́здить (е́здим)."
        },
        {
          id: "d13",
          prompt: "Вчера́ мы ________ в но́вый рестора́н в це́нтре. (completed round trip on foot)",
          options: ["шли", "ходи́ли", "е́хали", "идём"],
          answer: 1,
          explanation: "A completed past round trip on foot ('went there and came back') uses multidirectional past ходи́ли."
        },
        {
          id: "d14",
          prompt: "Когда́ я ________ на рабо́ту в метро́, я обы́чно слу́шаю подка́сты. (one-way leg in progress)",
          options: ["е́ду", "е́зжу", "иду́", "хожу́"],
          answer: 0,
          explanation: "Even with обы́чно, this highlights one specific direction ('while riding to work') as background for another action → unidirectional е́ду."
        }
      ]
    },
    {
      id: "reading",
      title: "Part 4: Everyday Reading & Conversational Sense",
      subtitle: "Read the Telegram message from your friend Sasha, then answer questions 15–18.",
      passage: {
        sender: "Са́ша (Telegram)",
        text: "Приве́т! Слу́шай, у нас пла́ны чуть-чу́ть поменя́лись. Встре́ча в пя́тницу бу́дет не в семь, а в полвосьмо́го, потому́ что Ма́ша заде́рживается на рабо́те. Мы реши́ли пойти́ в то грузи́нское кафе́ ря́дом с метро́, где мы бы́ли про́шлой о́сенью. Ты смо́жешь прийти́? Е́сли бу́дешь опа́здывать — ничего́ стра́шного, зака́жем тебе́ хачапу́ри зара́нее!"
      },
      questions: [
        {
          id: "d15",
          prompt: "What time is the meeting on Friday now?",
          options: ["7:00 PM", "7:30 PM", "8:30 PM", "6:30 PM"],
          answer: 1,
          explanation: "Полвосьмо́го (полови́на восьмо́го) = 'half of the eighth hour' = 7:30! Classic English-speaker trap (not 8:30)."
        },
        {
          id: "d16",
          prompt: "Why did the time change?",
          options: ["The café opens later.", "Sasha forgot another appointment.", "Masha is running late at work.", "It is raining heavily."],
          answer: 2,
          explanation: "Ма́ша заде́рживается на рабо́те = Masha is getting held up / running late at work."
        },
        {
          id: "d17",
          prompt: "What does «ничего́ стра́шного» mean in this context?",
          options: ["Nothing scary happened.", "No big deal / Don't worry about it.", "That would be terrible.", "Don't be late."],
          answer: 1,
          explanation: "Ничего́ стра́шного is one of Russian's most useful everyday reassurance phrases ('no big deal / no worries')."
        },
        {
          id: "d18",
          prompt: "What does Sasha offer to do if you're late?",
          options: ["Wait outside the metro.", "Reschedule to Saturday.", "Order khachapuri for you in advance.", "Call you a taxi."],
          answer: 2,
          explanation: "зака́жем тебе́ хачапу́ри зара́нее = we'll order khachapuri for you ahead of time."
        }
      ]
    }
  ],
  refresherTable: {
    headers: ["Case", "Question", "Masc. / Neut. Noun", "Fem. Noun", "Masc. / Neut. Adj.", "Fem. Adj.", "Core Triggers"],
    rows: [
      ["Nom.", "кто? что?", "— / -о, -е", "-а / -я / -ь", "-ый / -ое", "-ая", "Subject"],
      ["Gen.", "кого́? чего́?", "-а / -я", "-ы / -и", "-ого / -его", "-ой / -ей", "нет, у, из, от, без, для, по́сле, до"],
      ["Dat.", "кому́? чему́?", "-у / -ю", "-е / -и", "-ому / -ему", "-ой / -ей", "к, по, звони́ть, помога́ть, нра́виться"],
      ["Acc.", "кого́? что?", "Masc: Inan=Nom, Anim=Gen; Neut=Nom", "-у / -ю (-ь unch.)", "Masc: Inan=Nom, Anim=Gen; Neut=Nom", "-ую / -юю", "Direct obj., в/на (motion куда́?)"],
      ["Inst.", "кем? чем?", "-ом / -ем", "-ой / -ей / -ью", "-ым / -им", "-ой / -ей", "с, за, над, под, пе́ред, ме́жду, занима́ться"],
      ["Prep.", "о ком? о чём?", "-е (-и for -ий/-ие)", "-е (-и for -ия/-ь)", "-ом / -ем", "-ой / -ей", "в, на (location где?), о/об"]
    ]
  }
};
