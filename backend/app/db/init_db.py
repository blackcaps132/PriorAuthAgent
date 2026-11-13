from app.db.session import engine
from app.db.base_class import Base
from app.models import domain # Important to import all models to register them

def init_db():
    Base.metadata.create_all(bind=engine)

if __name__ == "__main__":
    print("Initializing database...")
    init_db()
    print("Database initialized successfully.")
