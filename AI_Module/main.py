
from extraction import extract_knowledge

sample_submission = """
Whenever a customer places an urgent order,
we prioritise it.

However, if the stock is unavailable,
we inform the customer before accepting the order.
"""

sample_source_id = "SRC001"

try:
    results = extract_knowledge(
        submission_text=sample_submission,
        source_id=sample_source_id
    )

    print("\n========== EXTRACTED KNOWLEDGE ==========\n")

    for index, record in enumerate(results, start=1):
        print(f"\nRecord {index}")
        for field, value in record.items():
            print(f"{field}: {value}")

    print("\n========== EXTRACTION COMPLETE ==========")

except Exception as error:
    print("Something went wrong:", error)
